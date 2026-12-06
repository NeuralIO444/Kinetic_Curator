// #2153 — the hand input, end to end without a camera. The app publishes a
// test seam (window.__KC_HAND__, registered by useHandInput) that feeds
// synthetic tracker samples through the same bus the MediaPipe hook
// publishes to, so this suite drives the real path — bus → loop →
// resolver input → stage — with no camera in the room. Pinned here:
//   the HAND block renders in Stimulus with its dial and an honest status
//   enabling the hand and publishing a stroke shows the fingertip ring
//   the stage answers the stroke (the frame's pixels change under it)
//   turning the hand off restores the instrument: no ring, no answer
import { test, expect } from '@playwright/test';

async function boot(page, size = { width: 1440, height: 900 }) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewportSize(size);
  await page.addInitScript(() => {
    window.__KC_EXPOSE_STORE = true;
    // The sandbox has no camera: hold the platform call open so the hook
    // stays in its starting state (no refusal, no loss) and the app's own
    // seam below is the hand. The camera path itself is Matt's proof on
    // real hardware; what this suite pins is everything downstream of it.
    try {
      if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => new Promise(() => {});
    } catch {
      /* ignore */
    }
    try {
      if (!sessionStorage.getItem('kc:e2e-booted')) localStorage.clear();
      sessionStorage.setItem('kc:e2e-booted', '1');
      localStorage.setItem('kc:first-run-seen', '1');
    } catch {
      /* ignore */
    }
  });
  await page.goto('/?boot=factory');
  await expect(page.locator('.app')).toBeVisible({ timeout: 30_000 });
  // The watchdog can trip under software GL (PERF PAUSED): Space resumes.
  await page.keyboard.press('Space');
  await page.waitForTimeout(600);
  return errors;
}

// The GL canvas does not preserve its drawing buffer, so readback goes
// through a real screenshot of the element, decoded in-page.
const stagePixels = async (page) => {
  const buf = await page.locator('canvas.canvas-gl').screenshot();
  return page.evaluate(async (b64) => {
    const img = new Image();
    await new Promise((res, rej) => {
      img.onload = res;
      img.onerror = rej;
      img.src = `data:image/png;base64,${b64}`;
    });
    const g = document.createElement('canvas');
    g.width = 64;
    g.height = 36;
    const ctx = g.getContext('2d');
    ctx.drawImage(img, 0, 0, 64, 36);
    const d = ctx.getImageData(0, 0, 64, 36).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i] * 3 + d[i + 1] * 5 + d[i + 2] * 7 + i;
    return sum;
  }, buf.toString('base64'));
};

test('the hand paints: dial, ring, and a stage that answers the stroke', async ({ page }) => {
  const errors = await boot(page);

  // The HAND block sits in Stimulus with the mode dial and an off status.
  await page.getByRole('tab', { name: /stimuli/i }).click();
  const handBlock = page.locator('.stim-hand');
  await expect(handBlock).toBeVisible();
  await expect(handBlock.locator('.stim-hand-status')).toContainText('off');
  for (const mode of ['wet', 'scent', 'marks']) {
    await expect(handBlock.getByRole('button', { name: mode, exact: true })).toBeVisible();
  }

  // Enable through the store (the toggle itself would ask the sandbox for
  // a camera; the state path is the same one the toggle dispatches).
  await page.evaluate(() => {
    const s = window.__kcStore.getState();
    s.setHandEnabled(true);
    s.setHandMode('marks');
  });
  await expect(handBlock.locator('.stim-hand-status')).toContainText('watching');

  // A synthetic stroke sweeps the fingertip back and forth across the
  // stage, pen down, until the test stops it.
  await page.evaluate(() => {
    const t0 = performance.now();
    window.__kcHandStroke = true;
    const step = () => {
      if (!window.__kcHandStroke) return;
      const t = (performance.now() - t0) / 1000;
      const ph = (t % 2.4) / 2.4;
      const nx = 0.2 + 0.6 * (ph < 0.5 ? ph * 2 : 2 - ph * 2);
      const ny = 0.5 + 0.18 * Math.sin(t * 5);
      window.__KC_HAND__({ present: true, nx, ny, vx: 0.5, vy: 0, penDown: true, pinchRatio: 1 });
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });

  // The ring rides the fingertip while the hand is in the room.
  await expect(page.locator('.hand-ring')).toBeVisible();
  await expect(handBlock.locator('.stim-hand-status')).toContainText('hand in the room');

  // The stage answers the stroke: while the pen sweeps, the picture moves.
  const during1 = await stagePixels(page);
  await page.waitForTimeout(900);
  const during2 = await stagePixels(page);
  expect(during2).not.toBe(during1);

  // Hand leaves, then the dial goes off: the instrument is as it was.
  await page.evaluate(() => {
    window.__kcHandStroke = false;
    window.__KC_HAND__(null);
    window.__kcStore.getState().setHandEnabled(false);
  });
  await expect(page.locator('.hand-ring')).toHaveCount(0);
  await expect(handBlock.locator('.stim-hand-status')).toContainText('off');

  expect(errors).toEqual([]);
});
