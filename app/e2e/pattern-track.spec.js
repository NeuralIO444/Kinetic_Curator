// #1098 — a PATTERN track in the running instrument. Pixel readback is flaky in CI (see #1079), so
// this is a smoke test: a pattern track in each mode, still and drifting, must not fault the
// renderer, throw, or stall the frame loop. The pixels themselves are proven in
// src/pattern/patternRender.selfcheck.mjs (headless GL, exact colours).
import { test, expect } from '@playwright/test';
import { bootFactory } from './helpers/boot.js';

// PERF PAUSED is deliberately not here: on a slow CI runner the watchdog trips at boot, before any pattern exists
// (seen with fps 1.2 and the pill up before the layer was added). It says the runner is slow, not that the track faulted.
const faulted = (page) => page.locator('.status-pill', { hasText: /RENDER FAULT|GL CONTEXT LOST/i }).count();
const pillText = (page) => page.locator('.status-pill').allInnerTexts();

test('a PATTERN track draws in every mode, still and drifting, without faulting the renderer', async ({ page }) => {
  test.setTimeout(180_000); // 12 drift waits + 6 shuffles + boot, each queued behind ~1 frame/s of software GL
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  // #2627 — a STAGE spec: it proves the frame loop survives each pattern mode, so the loop stays running ('live'). The cost
  // is software GL (SwiftShader): the factory stage draws ~1-2 frames a second, so every store round-trip and wait below
  // queues behind a frame. That is why the budget is raised (setTimeout above, 30 s polls) and why the layer is polled for.
  await bootFactory(page, { stage: 'live' });
  const st = (fn, ...a) => page.evaluate(([f, args]) => window.__kcStore.getState()[f](...args), [fn, a]);
  const frames = () => page.evaluate(() => window.__kcStore.getState().fps);

  await expect(page.locator('.panel-canvas canvas').first()).toBeVisible();
  const kcLayers = await page.evaluate(() => window.__kcStore.getState().layers.length);

  await st('addPatternLayer', 'QUILT');
  // The layer lands on the store's next turn, not inside the call: a single read right after it saw no layer (and threw on
  // `.id` of undefined) when the loop held the thread. Poll for it. (#2627)
  const layerId = () =>
    page.evaluate(() => window.__kcStore.getState().layers.find((l) => l.type === 'pattern')?.id ?? null);
  await expect.poll(layerId, { timeout: 30_000 }).not.toBeNull();
  const id = await layerId();
  await expect
    .poll(() => page.evaluate(() => window.__kcStore.getState().layers.length), { timeout: 30_000 })
    .toBe(kcLayers + 1);

  for (const mode of ['QUILT', 'GLYPH', 'FIELD', 'TIDES', 'BLOCKS', 'PICTURE']) {
    // #1798: BLOCKS rides the same live-loop survival sweep · #1795: PICTURE too (re-pin cause: the new mode registers)
    await st('setPatternMode', id, mode);
    for (const drift of [0, 0.6]) {
      await st('setPatternParam', id, 'drift', drift);
      await page.waitForTimeout(900);
      expect(
        await faulted(page),
        `${mode} drift ${drift}: a fault pill is showing: ${JSON.stringify(await pillText(page))} ${JSON.stringify(errors.slice(0, 4))}`,
      ).toBe(0);
    }
    await st('shufflePattern', id);
    await page.waitForTimeout(500);
    expect(await faulted(page), `${mode} after shuffle`).toBe(0);
  }

  // the loop is still running: the fps readout is alive
  await expect.poll(frames, { timeout: 30_000 }).toBeGreaterThan(0);
  // removing it frees it and the KC picture carries on
  await st('removeLayer', id);
  await page.waitForTimeout(500);
  await expect
    .poll(() => page.evaluate(() => window.__kcStore.getState().layers.length), { timeout: 30_000 })
    .toBe(kcLayers);
  expect(await faulted(page)).toBe(0);
  expect(
    errors.filter((e) => !/favicon|ResizeObserver|Download the React DevTools/i.test(e)),
    'no page errors',
  ).toEqual([]);
});
