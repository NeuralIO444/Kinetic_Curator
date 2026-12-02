// #1103 — the top bar's expanding buttons: KIN, LOOKS, TASTE open to the full word on hover,
// keyboard focus and touch; LOOKS and TASTE cool down to LOK / TAS after use; nothing around
// them moves by a pixel. (#2050: the judge button is TASTE — VOICE names the costume deck.)
import { test, expect } from '@playwright/test';
import { bootFactory } from './helpers/boot.js';

// `settle` waits out the cold open (the verbs show their full names for ~2 s), so rest-state tests measure rest.
// `hold` stretches every timed window in the app (cold open, press flash, touch hold) by that factor, so a starved CI
// runner cannot miss one; the specs that watch a window pass it and scale their own waits to match.
//
// #2627 — none of this is about the stage: the verbs' widths, labels and heat are DOM + store + timers (the heat model
// reads wall-clock gaps and decays on the button's own cooling interval, not on a frame), so every spec here boots
// through the shared helper with the stage PAUSED. Under software GL the live factory stage draws ~1-2 frames a second,
// and each one is main-thread time the hover, press and width reads were starving behind. The exception is a spec that
// rolls the stage (below): see its `stage: 'live'`.
async function boot(page, { settle = true, hold = 1, stage = 'paused' } = {}) {
  await page.addInitScript((x) => {
    if (x > 1) window.__KC_HOLD_X = x;
  }, hold);
  await bootFactory(page, { stage });
  if (settle)
    await expect(page.locator('.kc-topbar-curator .kinetic-btn')).not.toHaveAttribute('data-open', 'true', {
      timeout: 6000 * hold,
    });
}
// A KIN tap re-rolls the stage on the main thread, and the heat model reads wall-clock gaps between taps (a 1000 ms rapid
// window, a 2 s warm window). On a slow or loaded runner a tap alone outlasts them, so the same keys heat the button on
// a fast machine and not on a slow one. These specs run the page on a paused fake clock instead: boot at real speed, then
// pause, and every gap is exactly the one the spec advances with `tick`, whatever the machine is doing.
async function bootPaused(page, { scope = null } = {}) {
  await page.clock.install({ time: new Date() });
  await boot(page, { settle: false });
  // the cold open settles at real speed; a starved runner gets a generous wait before the clock is paused
  await expect(page.locator('.kc-topbar-curator .kinetic-btn')).not.toHaveAttribute('data-open', 'true', {
    timeout: 30_000,
  });
  // the START pill sizes the decks each pass deals from — since #2452 it is no ceiling (CHAOS is reachable at
  // every scope at full heat): a spec that cares says which scope it stands at
  if (scope) await page.evaluate((m) => window.__kcStore.getState().setStartupMode(m), scope);
  await page.clock.pauseAt(new Date(Date.now() + 1000));
}
// Advance the page's clock a little, running its timers (frames, the cooling tick) as it goes.
const tick = (page, ms) => page.clock.runFor(ms);
// Jump the page's clock far ahead (a run lapsing): due timers fire once, not once per frame (a 20 s runFor would draw 1200 frames).
const leap = (page, ms) => page.clock.fastForward(ms);
const group = (page) => page.locator('.kc-topbar-curator');
const btn = (page, name) => group(page).getByRole('button', { name });
const width = async (loc) => Math.round((await loc.boundingBox()).width);
// A width that has stopped moving: the same value on reads 250 ms apart. The verbs cool down letter by letter after
// the cold open, so a width read the moment `data-open` clears can still be mid-glide (seen on CI: a CURATOR "rest"
// of 68-80 px against a settled one in the low 60s, so the flash's +20 could never be reached).
async function settledWidth(page, loc) {
  let prev = -1;
  for (let i = 0; i < 40; i++) {
    const w = await width(loc);
    if (w === prev) return w;
    prev = w;
    await page.waitForTimeout(250);
  }
  return prev;
}
// What the eye reads: the short layer at rest, the full layer once it has faded in.
const text = (loc) =>
  loc.evaluate((e) => {
    const full = e.querySelector('.xl-swap-full');
    const short = e.querySelector('.xl-swap-short');
    const shown = parseFloat(getComputedStyle(full).opacity) > 0.5 ? full : short;
    return shown.textContent.replace(/\s+/g, ' ').trim();
  });

test('LOOKS and TASTE rest as L and T, open to the full word on hover, then cool down to LOK and TAS', async ({
  page,
}) => {
  await boot(page);
  const looks = btn(page, /^Looks/);
  const taste = btn(page, /^Taste/);
  expect(await text(looks)).toBe('l');
  expect(await text(taste)).toBe('t');
  const rest = { l: await width(looks), t: await width(taste) };

  await looks.hover();
  await expect.poll(async () => width(looks), { timeout: 2000 }).toBeGreaterThan(rest.l + 20);
  await expect.poll(() => text(looks)).toBe('looks ▾');
  await taste.hover();
  await expect.poll(async () => width(taste)).toBeGreaterThan(rest.t + 40);
  await expect.poll(() => text(taste)).toMatch(/^taste: /);

  await page.mouse.move(600, 600); // away
  await expect.poll(() => text(looks), { timeout: 2000 }).toBe('lok');
  await expect.poll(() => text(taste), { timeout: 2000 }).toBe('tas');
  expect(await width(looks), 'LOK is between L and LOOKS').toBeGreaterThan(rest.l);
  expect(
    await looks.locator('.xl-swap-short').evaluate((e) => getComputedStyle(e).textTransform),
    'casing is CSS (.act)',
  ).toBe('uppercase');
});

test('keyboard focus opens them; the accessible name is the full word at every size', async ({ page }) => {
  await boot(page);
  const looks = btn(page, /^Looks/);
  await expect(looks).toHaveAttribute('aria-label', 'Looks — pick a complete layout');
  const before = await width(looks);
  await looks.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab'); // keyboard modality => :focus-visible
  await expect.poll(async () => width(looks)).toBeGreaterThan(before + 20);
});

test('a touch opens KIN, LOOKS and TASTE, and they close by themselves', async ({ browser }) => {
  const ctx = await browser.newContext({ hasTouch: true, viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  await boot(page, { hold: 4 });
  const kin = group(page).locator('.kinetic-btn');
  // the cold open is still cooling on a slow runner: wait for the resting width (two equal samples; the pill's own
  // padding sets the floor since #1122), or w0 is sampled mid-glide
  let prev = -1;
  await expect
    .poll(
      async () => {
        const w = await width(kin);
        const same = w === prev;
        prev = w;
        return same;
      },
      { timeout: 8000 },
    )
    .toBe(true);
  const w0 = await width(kin);
  await kin.dispatchEvent('pointerdown', { pointerType: 'touch', bubbles: true });
  await expect(kin).toHaveAttribute('data-open', 'true');
  await expect.poll(async () => width(kin)).toBeGreaterThan(w0 + 15);
  await expect(kin).not.toHaveAttribute('data-open', 'true', { timeout: 10000 }); // 1.5 s × 4
  await ctx.close();
});

test('opening and closing them never moves the rest of the bar', async ({ page }) => {
  await boot(page);
  const anchors = page.locator('.palette-chip-track, .palette-controls');
  const before = await anchors.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
  for (const name of [/^Looks/, /^Taste/]) {
    await btn(page, name).hover();
    await page.waitForTimeout(350);
  }
  const during = await anchors.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
  await page.mouse.move(600, 600);
  await page.waitForTimeout(450);
  const after = await anchors.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
  expect(during, 'the palette chips and controls stay put while the left group breathes').toEqual(before);
  expect(after).toEqual(before);
});

test('KIN still builds and sheds heat: rapid taps widen it, and it cools back', async ({ page }) => {
  await bootPaused(page);
  const kin = group(page).locator('.kinetic-btn');
  const w0 = await settledWidth(page, kin);
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('k'); // the K key: click() waits for the opening label to settle
    await tick(page, 120); // exactly 120 ms between taps, on the page's own clock
  }
  await expect.poll(async () => width(kin)).toBeGreaterThan(w0 + 40);
  await page.mouse.move(600, 600);
  await leap(page, 20_000); // the run lapses and the heat decays on the page's clock; the width glide plays out in real time
  await expect.poll(async () => width(kin), { timeout: 15_000 }).toBeLessThanOrEqual(w0 + 2);
});

test('cold open: KINETIC and CURATOR show their full names, then cool down to KIN and CUR; L and T stay L and T', async ({
  page,
}) => {
  // The arrival latch rides in the page from document start (#2428): every 25 ms it checks whether a verb's
  // letters have all arrived while its cold open stands, and if so keeps the width it finds. A latch, not a
  // poll, because the arrival state is transient and the runner is starved: the boot's long tasks make a single
  // Node-side evaluate round-trip take 5 s or more, so a fixed-budget poll (4000 ms, as this test used) can
  // spend its whole budget in transit and time out while the letters stand at full opacity in the page — and a
  // sampler that only starts watching after boot can still miss the window entirely, arriving after the
  // cold-open timer has fired and the first letter has started to let go. The latch's ticks are due from the
  // first milliseconds, ahead of the cold-open timer in the page's own queue, so it sees the arrival on the
  // page's clock however the runner is loaded.
  await page.addInitScript(() => {
    window.__kcColdOpen = {};
    setInterval(() => {
      for (const [key, sel] of [
        ['kin', '.kinetic-btn'],
        ['cur', '.randomize-btn'],
      ]) {
        if (window.__kcColdOpen[key]) continue;
        const btnEl = document.querySelector(`.kc-topbar-curator ${sel}`);
        if (!btnEl || btnEl.getAttribute('data-open') !== 'true') continue;
        const letters = btnEl.querySelectorAll('.xl-ch');
        if (letters.length > 0 && [...letters].every((e) => parseFloat(getComputedStyle(e).opacity) > 0.99))
          window.__kcColdOpen[key] = Math.round(btnEl.getBoundingClientRect().width);
      }
    }, 25);
  });
  await boot(page, { settle: false, hold: 4 }); // 4× the real 2.2 s, so a slow runner cannot miss it
  const kin = group(page).locator('.kinetic-btn');
  const cur = group(page).locator('.randomize-btn');
  await expect(kin).toHaveAttribute('data-open', 'true');
  await expect(cur).toHaveAttribute('data-open', 'true');
  // the OPEN widths, latched in the page at the moment every letter had arrived (a width read from the Node
  // side right after data-open can still be the resting one, and one read after a starved round-trip can
  // already be the cooled one)
  await page.waitForFunction(() => window.__kcColdOpen?.kin && window.__kcColdOpen?.cur, null, {
    timeout: 15_000,
  });
  const opened = await page.evaluate(() => window.__kcColdOpen);
  expect(await text(btn(page, /^Looks/)), 'L is not part of the cold open').toBe('l');
  expect(await text(btn(page, /^Taste/))).toBe('t');
  await expect(kin).not.toHaveAttribute('data-open', 'true', { timeout: 15000 });
  await expect(cur).not.toHaveAttribute('data-open', 'true');
  await expect.poll(async () => width(kin), { timeout: 3000 }).toBeLessThan(opened.kin - 8);
  await expect.poll(async () => width(cur), { timeout: 3000 }).toBeLessThan(opened.cur - 8);
});

test('reduced motion: no cold open at all', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  await boot(page, { settle: false });
  await page.waitForTimeout(400);
  await expect(group(page).locator('.kinetic-btn')).not.toHaveAttribute('data-open', 'true');
  await expect(group(page).locator('.randomize-btn')).not.toHaveAttribute('data-open', 'true');
  await ctx.close();
});

test('the row reads START, KIN, L, T, CUR, B left to right; CURATOR is in capitals; BEAT is [•B] and opens to BEAT · 120', async ({
  page,
}) => {
  await boot(page);
  const parts = await group(page)
    .locator('.start-mode-btn, .kinetic-btn, .curator-voice-btn, .randomize-btn, .beat-btn')
    .evaluateAll((els) =>
      els.map((e) => ({
        cls: ['start-mode-btn', 'kinetic-btn', 'curator-voice-btn', 'randomize-btn', 'beat-btn'].find((c) =>
          e.classList.contains(c),
        ),
        x: Math.round(e.getBoundingClientRect().left),
      })),
    );
  expect(parts.map((p) => p.cls)).toEqual([
    'start-mode-btn',
    'kinetic-btn',
    'curator-voice-btn',
    'curator-voice-btn',
    'randomize-btn',
    'beat-btn',
  ]);
  expect(parts.map((p) => p.x)).toEqual([...parts.map((p) => p.x)].sort((a, b) => a - b));
  const cur = group(page).locator('.randomize-btn');
  expect(
    await cur.evaluate((e) => getComputedStyle(e.querySelector('.xl-head')).textTransform),
    'CURATOR is in capitals',
  ).toBe('uppercase');
  await expect(cur).toHaveAttribute('aria-label', /^Curator/);
  await expect(page.locator('.palette-strip .palette-mix .beat-btn'), 'BEAT left the palette strip').toHaveCount(0);
  const beat = group(page).locator('.beat-btn');
  await expect(beat.locator('.beat-dot')).toBeVisible();
  const rest = await width(beat);
  await beat.hover();
  await expect.poll(async () => width(beat)).toBeGreaterThan(rest + 30);
  await expect(beat).toContainText(/beat · 120/i);
  await page.mouse.move(600, 600);
  await expect.poll(async () => width(beat)).toBeLessThanOrEqual(rest + 1);
  // the click still opens the tempo menu
  await beat.click();
  await expect(page.locator('.beat-menu')).toBeVisible();
});

test('a K press flashes KINETIC in full and cools it down, with the pointer nowhere near', async ({ page }) => {
  // #2645 — back on the paused boot. The one still a roll owes is a frame of the boot population; under SwiftShader it
  // cost ~2.3 s (5+ s with two workers) and held the next frame commit, so the width glide stalled inside the flash
  // window (paused 2/10 vs live 10/10). The quad draw now compiles out the shader branches no mark can enter
  // (quadLean.selfcheck), and the still costs well under half of that.
  await boot(page, { hold: 4, stage: 'paused' });
  await page.mouse.move(600, 600);
  const kin = group(page).locator('.kinetic-btn');
  const rest = await width(kin);
  await page.keyboard.press('k');
  await expect(kin).toHaveAttribute('data-open', 'true');
  await expect.poll(async () => width(kin)).toBeGreaterThan(rest + 12);
  await expect(kin).not.toHaveAttribute('data-open', 'true', { timeout: 8000 }); // ~1.2 s (×4 here), then it cools
  await expect.poll(async () => width(kin), { timeout: 6000 }).toBeLessThanOrEqual(rest + 2);
});

test('a CURATOR roll flashes CURATOR in full and cools it down, even when the pointer has left', async ({ page }) => {
  // #2645 — back on the paused boot. The one still a roll owes is a frame of the boot population; under SwiftShader it
  // cost ~2.3 s (5+ s with two workers) and held the next frame commit, so the width glide stalled inside the flash
  // window (paused 2/10 vs live 10/10). The quad draw now compiles out the shader branches no mark can enter
  // (quadLean.selfcheck), and the still costs well under half of that.
  await boot(page, { hold: 4, stage: 'paused' });
  const cur = group(page).locator('.randomize-btn');
  await expect(cur).not.toHaveAttribute('data-open', 'true', { timeout: 6000 * 4 });
  const rest = await settledWidth(page, cur);
  await cur.click();
  await page.mouse.move(600, 600);
  await expect(cur).toHaveAttribute('data-open', 'true');
  await expect.poll(async () => width(cur)).toBeGreaterThan(rest + 20);
  await expect(cur).not.toHaveAttribute('data-open', 'true', { timeout: 8000 });
  await expect.poll(async () => width(cur), { timeout: 4000 }).toBeLessThanOrEqual(rest + 2);
});

// ── the polish: shimmer, letters that let go one at a time, a glide instead of steps ──
test('the sheen: KINETIC and CURATOR shimmer at rest, go quiet in use, and come back never-pressed-style only after idle', async ({
  page,
}) => {
  await boot(page);
  await page.mouse.move(600, 600);
  const kin = group(page).locator('.kinetic-btn');
  const cur = group(page).locator('.randomize-btn');
  const anim = (loc) => loc.evaluate((e) => getComputedStyle(e, '::after').animationName);
  await expect(kin).toHaveClass(/xl-shimmer/);
  await expect(cur).toHaveClass(/xl-shimmer/);
  expect(await anim(kin)).toBe('stim-shimmer');
  expect(await anim(cur)).toBe('stim-shimmer');
  for (const name of [/^Looks/, /^Taste/]) await expect(btn(page, name)).not.toHaveClass(/xl-shimmer/);
  await expect(group(page).locator('.beat-btn')).not.toHaveClass(/xl-shimmer/);
  await kin.hover();
  expect(await anim(kin), 'quiet while the pointer is on it').toBe('none');
  await page.mouse.move(600, 600);
  await page.keyboard.press('k'); // a press: the invitation is accepted
  await expect(kin).not.toHaveClass(/xl-shimmer/);
  await expect(cur).toHaveClass(/xl-shimmer/); // CURATOR has not been pressed yet
  await cur.click();
  await expect(cur).not.toHaveClass(/xl-shimmer/);
});

test('no sheen with reduced motion', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  await boot(page, { settle: false });
  const disp = await group(page)
    .locator('.kinetic-btn')
    .evaluate((e) => getComputedStyle(e, '::after').display);
  expect(disp).toBe('none');
  await ctx.close();
});

test('cooling is letter by letter, last letter first, and the width glides rather than stepping', async ({ page }) => {
  // Settle switch (Matt's 2026-11-30 ruling on the never-pause branch):
  // the 25 ms letter sampler below starved on the CI runner while the
  // loop rendered through collapse under the never-pause law — samples
  // arrived too sparse to see the letters let go in order. The
  // test-only flags hold the render loop still (__KC_TEST_SETTLE;
  // __KC_GOVERNOR_OFF, #655, keeps the governor from shedding or
  // restaging against a deliberately held loop). The cooling itself is
  // a timer/CSS mechanism, untouched: the letters still let go one by
  // one, in the order asserted below. Scoped to this test only — the
  // rest of this file keeps the live loop.
  await page.addInitScript(() => {
    window.__KC_GOVERNOR_OFF = true;
    window.__KC_TEST_SETTLE = true;
  });
  await boot(page);
  const kin = group(page).locator('.kinetic-btn');
  await kin.hover();
  await expect
    .poll(() =>
      kin
        .locator('.xl-ch')
        .evaluateAll((els) => els.filter((e) => parseFloat(getComputedStyle(e).opacity) > 0.95).length),
    )
    .toBe(4);
  // leave and sample the letters every 25 ms
  await page.mouse.move(600, 600);
  const samples = await page.evaluate(async () => {
    const letters = [...document.querySelectorAll('.kc-topbar-curator .kinetic-btn .xl-ch')];
    const out = [];
    const t0 = performance.now();
    while (performance.now() - t0 < 900) {
      out.push(letters.map((l) => parseFloat(getComputedStyle(l).opacity)));
      await new Promise((r) => setTimeout(r, 25));
    }
    return out;
  });
  const visible = samples.map((row) => row.filter((o) => o > 0.5).length);
  expect(visible[visible.length - 1], 'all four are gone at the end').toBe(0);
  expect(new Set(visible).size, 'it passes through 3, 2, 1: not all at once').toBeGreaterThanOrEqual(3);
  // the last letter goes before the first: the first column is the last to fade
  const firstGone = samples.findIndex((row) => row[0] < 0.5);
  const lastGone = samples.findIndex((row) => row[3] < 0.5);
  expect(lastGone, 'the last letter lets go first').toBeLessThan(firstGone);
  for (let i = 1; i < visible.length; i++)
    expect(visible[i], 'letters never come back while cooling').toBeLessThanOrEqual(visible[i - 1]);
});

test('KIN cools by gliding: its width passes through many in-between values, never jumping', async ({ page }) => {
  // Settle switch (Matt's 2026-11-30 ruling on the never-pause branch):
  // the width sampler below is this suite's standing starvation
  // suspect — on the previous head it survived, but with the loop
  // rendering through collapse it saw too few in-between widths to
  // judge the glide. The glide it measures is a CSS min-width
  // transition and the sampler is the test's own rAF loop; neither
  // needs the render loop. The test-only flags hold the loop still
  // (__KC_TEST_SETTLE; __KC_GOVERNOR_OFF, #655, keeps the governor
  // from shedding or restaging against the held loop), scoped to
  // this test.
  await page.addInitScript(() => {
    window.__KC_GOVERNOR_OFF = true;
    window.__KC_TEST_SETTLE = true;
  });
  await bootPaused(page);
  const kin = group(page).locator('.kinetic-btn');
  const rest = await settledWidth(page, kin);
  // heat it on the paused clock: four K taps exactly 110 ms apart heat the button however slow the runner is
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('k');
    await tick(page, 110);
  }
  await expect.poll(async () => width(kin)).toBeGreaterThan(rest + 40);
  await page.clock.resume(); // from here the page's clock runs for real: the glide below is the one a person would see
  // start the sampler BEFORE the cooling begins: awaiting the evaluate first lets a loaded runner spend the whole glide
  // in the round-trip, so the sampler would see only the finished state (no in-between widths at all)
  // each sample carries its own timestamp: a loaded runner stretches the frame tick (a stalled tick would otherwise read
  // as a "jump"), so the glide is judged by its SPEED between samples, never by the size of one step
  const sampling = page.evaluate(async () => {
    const el = document.querySelector('.kc-topbar-curator .kinetic-btn');
    const out = [];
    let glide = null; // the width transition the button wears while it cools (#1103)
    const t0 = performance.now();
    while (performance.now() - t0 < 8000) {
      out.push([performance.now(), el.getBoundingClientRect().width]);
      if (!glide && el.dataset.cooling === 'true') {
        const cs = getComputedStyle(el);
        const props = cs.transitionProperty.split(',').map((x) => x.trim());
        const durs = cs.transitionDuration.split(',').map((x) => x.trim());
        const i = props.indexOf('min-width');
        glide = { present: i >= 0, seconds: i >= 0 ? parseFloat(durs[i % durs.length]) : 0 };
      }
      await new Promise((r) => requestAnimationFrame(r));
    }
    return { out, glide };
  });
  await page.mouse.move(600, 600); // the cooling the sampler is already watching
  let samples = await sampling;
  // the mechanism, not the runner's frame rate: while cooling, min-width eases between the heat ticks (a step would be 0 s)
  expect(samples.glide, 'the button was seen cooling').not.toBeNull();
  expect(samples.glide.present && samples.glide.seconds, 'min-width glides while it cools').toBeGreaterThan(0);
  samples = samples.out;
  const widths = samples.map((s) => s[1]);
  // "many in-between values" is counted in ticks the glide actually spans, not in a fixed 12 distinct widths: a loaded
  // runner stretches the tick, so the same glide lands on fewer of them. A step has ~0 samples between its two ends.
  const lo = Math.min(...widths) + 1;
  const hi = Math.max(...widths) - 1;
  const between = widths.filter((w) => w > lo && w < hi);
  expect(between.length, 'a glide passes through many widths').toBeGreaterThanOrEqual(8);
  expect(new Set(between.map((w) => Math.round(w))).size, 'and they are not one width repeated').toBeGreaterThanOrEqual(
    4,
  );
  // and never an outright collapse: even a stalled frame stays well under 1.5 px/ms
  let maxSpeed = 0;
  for (let i = 1; i < samples.length; i++) {
    const dt = Math.max(1, samples[i][0] - samples[i - 1][0]);
    maxSpeed = Math.max(maxSpeed, Math.abs(samples[i][1] - samples[i - 1][1]) / dt);
  }
  expect(maxSpeed, `the fastest stretch was ${maxSpeed.toFixed(2)} px/ms`).toBeLessThan(1.5);
});

// ── #2050 — the taster's name and KIN's next pass ──────────────────────────
const micro = async (loc) => (await loc.locator('.tb-micro').textContent())?.trim().toLowerCase();

test('TASTE: the readout names the standing taster, and DICE when off', async ({ page }) => {
  await boot(page);
  const taste = btn(page, /^Taste/);
  await expect(taste).toHaveAttribute('aria-label', /^Taste: overlap — who tastes the CURATOR candidates/);
  expect(await micro(taste), 'the default taster stands on the button').toBe('overlap');

  await taste.click();
  const menu = group(page).locator('.curator-voice-menu');
  await expect(menu.locator('.curator-voice-menu-head')).toHaveText(/who tastes the curator candidates/i);
  await menu.getByRole('menuitem', { name: /taste: off/i }).click();
  expect(await micro(taste), 'off honestly reads DICE').toBe('dice');
  await expect(taste).toHaveAttribute('aria-label', /^Taste: dice — /);

  await taste.click();
  await menu.getByRole('menuitem', { name: /^taste: cover$/i }).click();
  expect(await micro(taste), 'the picked taster stands in their place').toBe('cover');
  await expect(taste).toHaveAttribute('aria-label', /^Taste: cover — /);
});

test('KIN detent: the next pass stands at rest, steps with the run, and full heat promises CHAOS at MED too', async ({
  page,
}) => {
  await bootPaused(page, { scope: 'med' }); // below KOZ — since #2452 the scope sizes the decks, not the promise
  const kin = group(page).locator('.kinetic-btn');
  const next = kin.locator('.kin-next');
  await expect(next).toHaveText('LOOK');
  await expect(next).toHaveAttribute('data-next', 'look');

  await page.keyboard.press('k');
  await tick(page, 300);
  await expect(next, 'after tap 1 the next tap is the voice pass').toHaveText('VOICE');
  await page.keyboard.press('k');
  await tick(page, 300);
  await expect(next, 'after tap 2 the run is already hot: the next tap is the chaos pass').toHaveText('CHAOS');
  await expect(next).toHaveAttribute('data-next', 'chaos');
  // Hammer: heat pegs, and the detent keeps promising CHAOS — at MED exactly as at KOZ.
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('k');
    await tick(page, 90);
    await expect(next).toHaveText('CHAOS');
  }
  await expect(next).toHaveAttribute('data-next', 'chaos');
  // The run lapses: the detent returns to LOOK on the router's own clock.
  await leap(page, 6000);
  await expect(next, 'the lapsed run reads LOOK again').toHaveText('LOOK');
});

test('KIN detent at KOZ: the same hammering does promise CHAOS', async ({ page }) => {
  await bootPaused(page, { scope: 'koz' });
  const next = group(page).locator('.kinetic-btn').locator('.kin-next');
  await expect(next).toHaveText('LOOK');
  await page.keyboard.press('k');
  await tick(page, 150);
  await page.keyboard.press('k');
  await tick(page, 150);
  await expect(next, 'two quick taps heat the run past the curator pass').toHaveText('CHAOS');
  await expect(next).toHaveAttribute('data-next', 'chaos');
});
