// lookLandingReset.selfcheck.mjs — the Look-reset law, completed on the
// roll road. A Look-scoped field that does not stand down leaks into every
// later deal (the OV1+OV2 overprint leak, fixed in PR #2857 for
// OVERLAP_KEYS on all three roads). applyPreset (#2102/#2252) resets all
// three families — ACCUM_KEYS return to defaults, SCANO_KEYS are removed —
// but kineticRoll only reset OVERLAP_KEYS, and lookPass never reset
// ACCUM_KEYS at all, so a roll or a sweep deal that passed a scanography
// or accumulation Look inherited its keys. This suite pins the completed
// law on both roads:
//
// - kineticRoll: after every roll, SCANO_KEYS are absent unless the dealt
//   preset declares them, and ACCUM_KEYS hold their defaults unless the
//   dealt preset declares them.
// - kineticRoll: a locked scanography key survives the roll.
// - lookPass: the same reset on the sweep road (regression guard).
import assert from 'node:assert/strict';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const okAsync = async (name, fn) => {
  await fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const { DEFAULT_LAYOUT_PARAMS, SCANO_KEYS } = await import('../data/layout-modes.js');
const { ACCUM_KEYS } = await import('../state/kineticSweep.mjs');
const { COMPOSITION_PRESETS } = await import('../data/presets.js');

const offDefault = (k) => {
  const d = DEFAULT_LAYOUT_PARAMS[k];
  return typeof d === 'boolean' ? !d : typeof d === 'number' ? d + 0.37 : d;
};
const armedParams = () => {
  const p = { ...DEFAULT_LAYOUT_PARAMS, composition: 'slit-scan' };
  for (const k of SCANO_KEYS) p[k] = 0.5;
  for (const k of ACCUM_KEYS) p[k] = offDefault(k);
  return p;
};
const mulberry32 = (a) => () => {
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

await okAsync('kineticRoll: scano and accum keys stand down when the dealt preset does not declare them', async () => {
  const { useStore } = await import('../state/store.js');
  const realRandom = Math.random;
  useStore.setState({
    seed: 0xc0ffee,
    paletteId: 'praystation',
    paletteOverrides: null,
    layoutParams: armedParams(),
    layers: [
      {
        id: 'kc0',
        name: 'KC-1',
        type: 'content',
        visible: true,
        layerBlendMode: 'normal',
        layerOpacity: 1,
        patch: { mode: 'off', to: null, strength: 0.16 },
      },
    ],
    activeLayerId: 'kc0',
    layerSnapshots: {},
    lockedParams: {},
    armedMode: null,
    armedMotion: null,
  });
  Math.random = mulberry32(31337);
  try {
    for (let i = 0; i < 90; i++) {
      useStore.getState().kineticRoll();
      const lp = useStore.getState().layoutParams;
      const dealt = COMPOSITION_PRESETS.find((p) => p.id === lp.composition);
      const declared = dealt?.params || {};
      for (const k of SCANO_KEYS)
        assert.ok(k in declared || !(k in lp), `roll ${i}: ${k} leaked into ${lp.composition}`);
      for (const k of ACCUM_KEYS)
        assert.ok(
          k in declared || lp[k] === DEFAULT_LAYOUT_PARAMS[k],
          `roll ${i}: ${k} kept a dealt Look's value into ${lp.composition}`,
        );
    }
  } finally {
    Math.random = realRandom;
  }
});

await okAsync('kineticRoll: a locked scanography key survives the roll', async () => {
  const { useStore } = await import('../state/store.js');
  const realRandom = Math.random;
  useStore.setState({
    layoutParams: armedParams(),
    lockedParams: { scanoSmear: true },
    armedMode: null,
    armedMotion: null,
  });
  Math.random = mulberry32(4242);
  try {
    for (let i = 0; i < 12; i++) {
      useStore.getState().kineticRoll();
      assert.equal(useStore.getState().layoutParams.scanoSmear, 0.5, `roll ${i}: locked scanoSmear removed`);
    }
  } finally {
    Math.random = realRandom;
  }
});

await okAsync('lookPass: a dealt plain Look removes scano keys and resets accum keys', async () => {
  const { lookPass } = await import('../state/kineticSweep.mjs');
  const { assetRecords } = await import('../data/assetStyle.js');
  const { ASSETS } = await import('../data/assets/index.js');
  const { mkRng } = await import('../engine/prng.js');
  const records = assetRecords(ASSETS);
  const plain = COMPOSITION_PRESETS.find(
    (p) => !SCANO_KEYS.some((k) => k in (p.params || {})) && !ACCUM_KEYS.some((k) => k in (p.params || {})),
  );
  const st = { layoutParams: armedParams(), lockedParams: {}, armedMode: null, armedMotion: null };
  const r = lookPass(st, mkRng(77), { looks: [plain], records });
  assert.equal(r.lookId, plain.id);
  for (const k of SCANO_KEYS) assert.ok(!(k in r.layoutParams), `${k} removed by the deal`);
  for (const k of ACCUM_KEYS) assert.equal(r.layoutParams[k], DEFAULT_LAYOUT_PARAMS[k], `${k} back at its default`);
});

console.log(`lookLandingReset selfcheck: ${n} passed`);
