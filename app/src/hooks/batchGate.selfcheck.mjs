// batchGate.selfcheck — BATCH start gate incl. the resume edge (#569)
// and the one-truthful-reason law (#2508).
// Node-only, pure: canStartBatch takes snapshots, never the loop.
import { strict as assert } from 'node:assert';
import { canStartBatch } from './useMediaExport.js';
import { useStore } from '../state/store.js';

// Full matrix: exactly one gate fires, with its honest reason. Every
// refusal shares one shape — "Batch unavailable — <the blocker>" — so
// the same blocking state always produces the same sentence (#2508).
{
  const run = { running: true, rendering: false, accumOn: false };
  assert.deepStrictEqual(canStartBatch(run), { ok: true, reason: null }, 'clean state fires');
  assert.deepStrictEqual(
    canStartBatch({ ...run, rendering: true, renderKind: 'batch' }),
    { ok: false, reason: 'Batch unavailable — a batch is already running' },
    'a running batch names itself',
  );
  const paused = canStartBatch({ ...run, running: false });
  assert.strictEqual(paused.ok, false, 'paused refuses');
  assert.ok(paused.reason.includes('resume with Space'), 'paused reason names the resume step');
  assert.ok(paused.reason.startsWith('Batch unavailable — '), 'paused reason uses the shared shape');
  const accum = canStartBatch({ ...run, accumOn: true });
  assert.strictEqual(accum.ok, false, 'accum refuses');
  assert.ok(accum.reason.includes('ACCUM off'), 'accum reason names the cause');
  assert.ok(accum.reason.startsWith('Batch unavailable — '), 'accum reason uses the shared shape');
  console.log('[selfcheck] batch gate matrix');
}

// #2508 — the render reason names the render ACTUALLY in flight. The
// shared isRendering flag used to report "Batch already running" during
// a RENDER MOVIE or RENDER STILL take, when no batch was running.
{
  const run = { running: true, rendering: true, accumOn: false };
  assert.strictEqual(
    canStartBatch({ ...run, renderKind: 'movie' }).reason,
    'Batch unavailable — a movie render is running',
    'movie render is named as a movie render',
  );
  assert.strictEqual(
    canStartBatch({ ...run, renderKind: 'still' }).reason,
    'Batch unavailable — a still render is running',
    'still render is named as a still render',
  );
  assert.strictEqual(
    canStartBatch({ ...run, renderKind: null }).reason,
    'Batch unavailable — a render is running',
    'an unidentified render still refuses, generically and truthfully',
  );
  assert.strictEqual(
    canStartBatch({ ...run, renderKind: 'bogus' }).reason,
    'Batch unavailable — a render is running',
    'an unknown kind falls back to the generic render reason',
  );
  console.log('[selfcheck] batch gate render-kind reasons');
}

// #2508 — precedence is fixed, so simultaneous blockers still yield ONE
// reason, and it is the same one every time: render > ACCUM > paused.
{
  const all = { running: false, rendering: true, renderKind: 'movie', accumOn: true };
  assert.strictEqual(
    canStartBatch(all).reason,
    'Batch unavailable — a movie render is running',
    'render blocker wins over ACCUM and paused',
  );
  assert.strictEqual(
    canStartBatch({ running: false, rendering: false, accumOn: true }).reason,
    'Batch unavailable — turn ACCUM off first (trails would bleed across seeds)',
    'ACCUM wins over paused when no render is in flight',
  );
  console.log('[selfcheck] batch gate precedence: one reason, fixed order');
}

// Resume edge: batch issued while paused, then unpaused — refuse, never
// hang; and refusal stores no intent, so resume leaves nothing orphaned.
// (The gate is a pure function of the snapshot: calling it paused twice
// then resumed proves no hidden state accumulates between calls.)
{
  const pausedSnap = { running: false, rendering: false, accumOn: false };
  const first = canStartBatch(pausedSnap);
  const second = canStartBatch(pausedSnap);
  assert.deepStrictEqual(first, second, 'repeated paused calls refuse identically (no intent stored)');
  assert.deepStrictEqual(
    canStartBatch({ ...pausedSnap, running: true }),
    { ok: true, reason: null },
    'unpause clears the refusal — re-issue fires, nothing orphaned, nothing auto-fires',
  );
  console.log('[selfcheck] batch resume edge: refuse-while-paused, fire-after-resume, no orphans');
}

// #2508 — the store side of the kind: setIsRendering records WHICH render
// holds the shared flag (the gate above can only name what this stores),
// in both the (bool, kind) and { rendering, kind } payload shapes, and
// clearing the flag clears the kind with it.
{
  const S = () => useStore.getState();
  S().setIsRendering(true, 'movie');
  assert.strictEqual(S().isRendering, true);
  assert.strictEqual(S().renderKind, 'movie', 'kind recorded beside the flag');
  S().setIsRendering({ rendering: true, kind: 'still' });
  assert.strictEqual(S().renderKind, 'still', 'object payload records its kind');
  S().setIsRendering(true);
  assert.strictEqual(S().renderKind, null, 'a kindless raise reads as an unidentified render');
  S().setIsRendering(true, 'bogus');
  assert.strictEqual(S().renderKind, null, 'an unknown kind is refused, not stored');
  S().setIsRendering(false);
  assert.strictEqual(S().isRendering, false);
  assert.strictEqual(S().renderKind, null, 'clearing the flag clears the kind');
  console.log('[selfcheck] render kind store plumbing');
}
