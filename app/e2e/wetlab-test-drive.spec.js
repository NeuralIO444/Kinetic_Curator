// TEST DRIVE T1 (issue 2342) — the WetLab preview plays a creature through its style's Canon default gaits on the
// beat: the toggle shows one button per gait with the current one pressed; switching gaits changes the motion;
// reduced motion holds the drive at its rest pose; no page or console errors. The clock is Playwright's, paused and
// stepped, so two reads at the same moment compare like with like. Set DRIVE_SHOTS=<dir> to save each state.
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

test('test drive: one button per Canon gait, the current one pressed; switching gaits changes the motion', async ({
  page,
}) => {
  const errors = await boot(page, { width: 1280, height: 900 });
  await expect(page.getByTestId('test-drive-toggle')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByTestId('test-drive-still')).toHaveCount(0);
  await shot(page, '1-off');

  await page.getByTestId('test-drive-toggle').click();
  await expect(page.getByTestId('test-drive-toggle')).toHaveAttribute('aria-pressed', 'true');
  for (const k of ['still', 'idle', 'performing']) await expect(page.getByTestId(`test-drive-${k}`)).toBeVisible();
  await expect(page.getByTestId('test-drive-idle')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('creature-miniature')).toHaveAttribute('data-test-drive', 'idle');

  // hold the clock: every read below is the same moment unless the clock is stepped
  await page.clock.pauseAt(Date.now() + 60_000);
  await page.clock.runFor(800);
  await page.getByTestId('test-drive-performing').click();
  const performing = await pose(page);
  await shot(page, '2-performing');
  if (process.env.DRIVE_SHOTS) {
    // the gait on the beat: the miniature at four quarter-beat steps (120 BPM: a beat is 500 ms)
    for (let i = 0; i < 4; i++) {
      await page.getByTestId('creature-miniature').screenshot({ path: `${process.env.DRIVE_SHOTS}/beat-${i}.png` });
      await page.clock.runFor(125);
    }
  }

  await page.getByTestId('test-drive-still').click();
  await expect(page.getByTestId('test-drive-still')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('test-drive-performing')).toHaveAttribute('aria-pressed', 'false');
  const still = await pose(page);
  expect(still).not.toEqual(performing); // same moment, another gait: the motion changed
  await page.getByTestId('test-drive-idle').click();
  const idle = await pose(page);
  expect(idle).not.toEqual(still);
  expect(idle).not.toEqual(performing);
  await page.clock.runFor(400);
  expect(await pose(page)).not.toEqual(idle); // and it plays on
  await shot(page, '3-idle');

  await page.getByTestId('test-drive-toggle').click();
  await expect(page.getByTestId('creature-miniature')).not.toHaveAttribute('data-test-drive', /.*/);
  await expect(page.getByTestId('test-drive-still')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('reduced motion: the test drive holds the gait at rest', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errors = await boot(page, { width: 1280, height: 900 });
  await page.getByTestId('test-drive-toggle').click();
  await expect(page.getByTestId('creature-miniature')).toHaveAttribute('data-test-drive-still', 'true');
  await page.clock.pauseAt(Date.now() + 60_000);
  await page.clock.runFor(200);
  const rest = await pose(page);
  await page.clock.runFor(500);
  expect(await pose(page)).toEqual(rest);
  await page.getByTestId('test-drive-idle').click();
  await page.clock.runFor(300);
  expect(await pose(page)).toEqual(rest); // every gait's rest is the same pose: nothing worn
  await shot(page, '4-reduced');
  expect(errors).toEqual([]);
});
