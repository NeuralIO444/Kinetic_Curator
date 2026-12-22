// #1144 — beat honesty: with no audio the dialed tempo is a REAL attack the stage can feel (the metro pulse is on by
// default, Matt 2026-10-11), and the BEAT dot flashes only while that pulse is actually running. The artist's pulse
// switch turns it off (dot still, no attacks) and back on.
//
// Written for a starved runner (software GL, ~1 fps, the watchdog pausing the instrument): clicks are dispatched (no
// actionability waits on a busy page), the instrument is re-asserted RUNNING while we wait, and attacks are COUNTED by the
// hook (a decaying value is read back wrongly when frames are rare).
import { test, expect } from '@playwright/test';

async function boot(page) {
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
}
const beats = (page) => page.evaluate(() => window.__kcMetroBeats || 0);
const keepRunning = (page) => page.evaluate(() => window.__kcStore.getState().setRunning(true));
// wait until `n` MORE attacks have been counted, keeping the instrument running; returns the elapsed milliseconds
async function waitForBeats(page, n, timeout = 40_000) {
  const from = await beats(page);
  const t0 = Date.now();
  await expect
    .poll(
      async () => {
        await keepRunning(page);
        return (await beats(page)) - from;
      },
      { timeout, intervals: [100] },
    )
    .toBeGreaterThanOrEqual(n);
  return Date.now() - t0;
}

test('on by default: real attacks and a live dot with no audio; the pulse switch stops them and starts them again', async ({
  page,
}) => {
  test.setTimeout(180_000);
  await boot(page);
  const dot = page.locator('.beat-dot');
  await keepRunning(page);
  await expect(dot).toHaveClass(/live/, { timeout: 30_000 });
  await waitForBeats(page, 2); // the dialed tempo is a real attack, not a drawn readout
  await page.locator('.beat-btn').dispatchEvent('click');
  const sw = page.getByRole('button', { name: 'pulse', exact: true });
  await expect(sw).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
  await sw.dispatchEvent('click');
  await expect(sw).toHaveAttribute('aria-pressed', 'false', { timeout: 30_000 });
  await expect(dot).not.toHaveClass(/live/, { timeout: 30_000 });
  const stopped = await beats(page);
  await keepRunning(page);
  await page.waitForTimeout(1600);
  expect((await beats(page)) - stopped).toBeLessThanOrEqual(1); // at most one attack already in flight
  await sw.dispatchEvent('click');
  await expect(sw).toHaveAttribute('aria-pressed', 'true', { timeout: 30_000 });
  await expect(dot).toHaveClass(/live/);
  await waitForBeats(page, 2);
});

test('the pulse follows the dialed tempo: the timer it asks for is 60000 / BPM (read from the request, not from wall time, which a starved runner cannot keep)', async ({
  page,
}) => {
  test.setTimeout(180_000);
  // record every timer the page asks for, before the app boots. The metro asks with setTimeout, one beat at a time (BC4 #2816); the
  // tempos below give delays nothing else in the app asks for
  await page.addInitScript(() => {
    window.__kcDelays = [];
    const real = window.setTimeout.bind(window);
    window.setTimeout = (fn, ms, ...rest) => {
      window.__kcDelays.push(ms);
      return real(fn, ms, ...rest);
    };
  });
  await boot(page);
  const asked = () => page.evaluate(() => window.__kcDelays.slice());
  await page.evaluate(() => {
    const s = window.__kcStore.getState();
    s.setBeatMetro(true);
    s.setBeatBpm(231);
  });
  await expect.poll(asked, { timeout: 30_000 }).toContain(60000 / 231);
  await page.evaluate(() => window.__kcStore.getState().setBeatBpm(77));
  await expect.poll(asked, { timeout: 30_000 }).toContain(60000 / 77);
  await page.evaluate(() => window.__kcStore.getState().setBeatBpm(97));
  await expect.poll(asked, { timeout: 30_000 }).toContain(60000 / 97);
});
