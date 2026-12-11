// TEST DRIVE T3 (issue 2344) — the baby preview: with the test drive on, the performer picks two bank creatures to make
// a trio with the one on the card; the baby they would have (bred through breedCreature, never banked) appears small
// beside its parent and moves with the same gait; the bank count does not change; reduced motion holds it still; no
// page or console errors. The clock is Playwright's, paused and stepped. Set DRIVE_SHOTS=<dir> to save the states.
/* global process: readonly */
import { test, expect } from '@playwright/test';

const shot = async (page, name) => {
  if (process.env.DRIVE_SHOTS) await page.screenshot({ path: `${process.env.DRIVE_SHOTS}/${name}.png` });
};
const cardShot = async (page, name) => {
  if (process.env.DRIVE_SHOTS)
    await page.getByTestId('creature-stage').screenshot({ path: `${process.env.DRIVE_SHOTS}/${name}.png` });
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
  // the empty lab; KIN lands creatures in the bank until there are three (the card's, plus two to pick)
  await page.locator('.cat-chip', { hasText: /^USER/ }).click();
  await page.getByTestId('open-wetlab-empty').click();
  await expect(page.getByTestId('wet-lab')).toBeVisible();
  await page.getByTestId('rung-creature').click();
  for (let i = 0; i < 8 && (await bankCount(page)) < 3; i++) {
    await page.getByTestId('kin-press').click();
    await page.clock.runFor(50);
  }
  expect(await bankCount(page)).toBeGreaterThanOrEqual(3);
  await expect(page.getByTestId('creature-miniature')).toBeVisible();
  return errors;
}

const bankCount = (page) => page.evaluate(() => window.__kcStore.getState().creatureRecords.length);

// the baby's parts, as its miniature draws them this frame
const babyPose = (page) =>
  page
    .getByTestId('test-drive-baby-miniature')
    .locator(':scope > g')
    .evaluateAll((gs) => gs.map((g) => g.getAttribute('transform')).join(' | '));

async function pickTwo(page) {
  for (const i of [1, 2]) {
    const sel = page.getByTestId(`test-drive-baby-pick-${i}`);
    const value = await sel.locator('option').nth(1).getAttribute('value');
    await sel.selectOption(value);
  }
}

test('baby preview: pick two bank creatures; the baby appears small, moves with the gait, and is never banked', async ({
  page,
}) => {
  test.setTimeout(180_000); // two live miniatures and a stepped clock: slower than the single-card drives
  const errors = await boot(page, { width: 1280, height: 900 });
  const before = await bankCount(page);
  await expect(page.getByTestId('test-drive-baby-row')).toHaveCount(0); // off: no baby row
  await page.getByTestId('test-drive-toggle').click();
  await expect(page.getByTestId('test-drive-baby-row')).toBeVisible();
  await expect(page.getByTestId('test-drive-baby-note')).toHaveText('pick two bank creatures to preview a baby');
  await expect(page.getByTestId('test-drive-baby')).toHaveCount(0);
  await shot(page, '1-drive-on');

  await pickTwo(page);
  const baby = page.getByTestId('test-drive-baby');
  await expect(baby).toBeVisible();
  const babyId = await baby.getAttribute('data-baby-id');
  expect(babyId).toMatch(/^cr-/);
  await expect(page.getByTestId('test-drive-baby-note')).toHaveText(`baby ${babyId} · previewed, never banked`);
  // small beside the parent, wearing the same gait
  const parentBox = await page.getByTestId('creature-miniature').boundingBox();
  const babyBox = await page.getByTestId('test-drive-baby-miniature').boundingBox();
  expect(babyBox.width).toBeLessThan(parentBox.width * 0.6);
  await expect(page.getByTestId('test-drive-baby-miniature')).toHaveAttribute(
    'data-test-drive',
    await page.getByTestId('creature-miniature').getAttribute('data-test-drive'),
  );

  // it moves on the beat: performing, read at stepped moments of a paused clock
  await page.getByTestId('test-drive-performing').click();
  await expect(baby).toBeVisible(); // the picks ride a gait switch
  await page.clock.pauseAt(Date.now() + 60_000);
  const poses = [];
  for (let i = 0; i < 4; i++) {
    await page.clock.runFor(200);
    poses.push(await babyPose(page));
  }
  expect(poses[0].length).toBeGreaterThan(0);
  expect(new Set(poses).size).toBeGreaterThan(1);
  await shot(page, '2-baby-performing');
  await cardShot(page, 'card-baby-performing');

  // never banked: the bank count holds, and the baby is not in it
  expect(await bankCount(page)).toBe(before);
  const ids = await page.evaluate(() => window.__kcStore.getState().creatureRecords.map((r) => r.id));
  expect(ids).not.toContain(babyId);

  // turning the drive off clears the baby; on again starts with no picks
  await page.getByTestId('test-drive-toggle').click();
  await expect(page.getByTestId('test-drive-baby')).toHaveCount(0);
  await page.getByTestId('test-drive-toggle').click();
  await expect(page.getByTestId('test-drive-baby')).toHaveCount(0);
  expect(await bankCount(page)).toBe(before);
  expect(errors).toEqual([]);
});

test('reduced motion: the baby holds still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = await boot(page, { width: 1280, height: 900 });
  await page.getByTestId('test-drive-toggle').click();
  await page.getByTestId('test-drive-performing').click();
  await pickTwo(page);
  await expect(page.getByTestId('test-drive-baby')).toBeVisible();
  await expect(page.getByTestId('test-drive-baby-miniature')).toHaveAttribute('data-test-drive-still', 'true');
  await page.clock.pauseAt(Date.now() + 60_000);
  await page.clock.runFor(200);
  const rest = await babyPose(page);
  for (let i = 0; i < 3; i++) {
    await page.clock.runFor(400);
    expect(await babyPose(page)).toEqual(rest);
  }
  await shot(page, '3-baby-reduced');
  expect(errors).toEqual([]);
});

test('phone width: the baby sits beside its parent', async ({ page }) => {
  const errors = await boot(page, { width: 390, height: 844 });
  await page.getByTestId('test-drive-toggle').click();
  await pickTwo(page);
  await expect(page.getByTestId('test-drive-baby')).toBeVisible();
  await page.getByTestId('creature-stage').scrollIntoViewIfNeeded();
  await page.clock.pauseAt(Date.now() + 60_000);
  await page.clock.runFor(500);
  await shot(page, '4-phone');
  await cardShot(page, 'card-phone');
  expect(errors).toEqual([]);
});
