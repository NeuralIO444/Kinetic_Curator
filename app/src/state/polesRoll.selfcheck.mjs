// node src/state/polesRoll.selfcheck.mjs
// POLES on the random doors: KINETIC's roll, RANDOMIZE and CURATE can turn it on, not too often; a locked ROTATE and
// REFINE are left alone; a Look clears it; CURATE replays.
import assert from 'node:assert';

const kept = new Map();
globalThis.localStorage = {
  getItem: (k) => (kept.has(k) ? kept.get(k) : null),
  setItem: (k, v) => kept.set(k, String(v)),
  removeItem: (k) => kept.delete(k),
};
globalThis.requestAnimationFrame = (fn) => {
  queueMicrotask(() => fn(performance.now()));
  return 1;
};
const { POLES_CHANCE, rollPoles } = await import('./polesRoll.mjs');
const { COMPOSITION_PRESETS, getPreset } = await import('../data/presets.js');
const { useStore } = await import('./store.js');
const S = () => useStore.getState();

// --- the deal -----------------------------------------------------------------
const seq = (...v) => {
  let i = 0;
  return () => v[i++];
};
assert.deepStrictEqual(rollPoles({ a: 1 }, seq(0, 0)), { a: 1, poles: 1 });
assert.deepStrictEqual(rollPoles({ a: 1 }, seq(0, 0.999)), { a: 1, poles: 3 });
assert.deepStrictEqual(rollPoles({ a: 1, poles: 2 }, seq(POLES_CHANCE, 0)), { a: 1 }, 'OFF is absent, never 0');
const standing = { a: 1, poles: 2 };
for (const locked of [{ rotate: true }, { poles: true }])
  assert.strictEqual(rollPoles(standing, seq(0, 0), { locked }), standing, 'a lock holds');

// --- the doors ----------------------------------------------------------------
const share = (press, n) => {
  let on = 0;
  for (let i = 0; i < n; i++) {
    press();
    if (S().layoutParams.poles) on++;
  }
  return on / n;
};
const near = (name, got) => assert.ok(got > 0.05 && got < 0.45, `${name}: on in ${got} of presses`);
near(
  'RANDOMIZE',
  share(() => S().randomizeUnlocked(), 120),
);
near(
  'KINETIC',
  share(() => S().kineticRoll(), 60),
);
// CURATE keeps the standing Look, and KINETIC's last roll may have left one that names its own POLES (4 of them do):
// those keep it on every press, which is their right and not the door's rate. Stand on a Look that names none.
const plain = COMPOSITION_PRESETS.find((p) => !('poles' in p.params));
const standOn = (look) => (S().applyPreset(look), S().commitVoiceMix());
standOn(plain);
near(
  'CURATE',
  share(() => S().curateUnlocked(), 60),
);

// CURATE is a pure function of the seed and the press
const press = () => {
  useStore.setState({ seed: 77, curatePress: 0 });
  return Array.from({ length: 12 }, () => (S().curateUnlocked(), S().layoutParams.poles));
};
assert.deepStrictEqual(press(), press(), 'the same presses deal the same POLES');

// a locked ROTATE is never overridden
useStore.setState({ lockedParams: { rotate: true }, layoutParams: { ...S().layoutParams, poles: undefined } });
assert.strictEqual(
  share(() => S().randomizeUnlocked(), 60),
  0,
  'a locked ROTATE keeps POLES off',
);
useStore.setState({ lockedParams: {} });

// --- a Look clears it, unless the Look names it -------------------------------------
const next = COMPOSITION_PRESETS.find((p) => !('poles' in p.params) && p.id !== S().layoutParams.composition);
S().setLayoutParam('poles', 2);
standOn(next);
assert.ok(!('poles' in S().layoutParams), 'the next Look does not inherit the magnets');
for (const p of COMPOSITION_PRESETS.filter((x) => 'poles' in x.params)) {
  const own = { ...p.params, composition: p.id };
  assert.strictEqual(rollPoles(own, seq(0, 0.999)), own, `${p.id} keeps its own POLES`);
  assert.strictEqual(getPreset(p.id).params.poles, p.params.poles);
}

console.log('polesRoll.selfcheck: OK');
