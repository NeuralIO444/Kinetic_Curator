// rotateSpinSlot.selfcheck.mjs — #2821 part 2: a layer's ROTATE spin takes ONE kineme slot per rate (it took up to 8,
// one per spin variant). Matt's ruling (2026-12-19): pixels identical, contract may change. The table entry is
// rotateSpinKineme(rev) (kind 9); each mark's own speed and direction ride its phase float as a signed period
// (spinSignedPeriod), and the shader's kind-9 branch turns it exactly as kind 1 turned the old per-variant entry.
//
//   A contract  one spinning layer is one slot whatever its population; three rates are three; every mark's signed
//               period is its old variant's period and direction; an asset's own kineme is untouched.
//   B parity    the CPU reference (motionCore rotateSpinPose) equals the old spinPose for every variant at every time.
//   C browser   (skipped when no Playwright browser is present) the real renderer: the new contract paints byte for byte
//               the frame of the same scene in the OLD encoding (one table entry per variant, phase 0), at four times,
//               plain and under reduced motion.
import assert from 'node:assert/strict';
import { buildSceneContract } from './sceneContract.js';
import { QUAD_VS } from './shaders.mjs';
import {
  KINEME_KINDS,
  SPIN_VARIANTS,
  spinKineme,
  spinVariant,
  spinSignedPeriod,
  rotateSpinKineme,
  getAssetKineme,
} from '../data/kinemes.js';
import { rotateSpinPose, spinPose } from '../engine/motionCore/kinemeSources.js';
import { ASSETS } from '../data/assets/index.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const ids = ASSETS.filter(
  (a) => (!a.regions || !a.regions.length) && /var\(--ink\)/.test(a.svg || '') && !getAssetKineme(a.id),
)
  .slice(0, 4)
  .map((a) => a.id);
const marks = (L, count) =>
  Array.from({ length: count }, (_, i) => ({
    assetId: ids[i % ids.length],
    x: 40 + (i % 8) * 45,
    y: 40 + Math.floor(i / 8) * 50,
    scale: 1.1,
    rotation: (i * 23) % 90,
    color: '#203040',
    accent: '#ff4444',
    alpha: 100,
    key: `${L}${i}`,
    seedOffset: i * 13,
  }));
const spinLayer = (id, rev, count = 32) => ({
  id,
  isFx: false,
  items: marks(id, count),
  layoutParams: { rotateSpin: rev },
});
const contract = (layers, doc = {}) => buildSceneContract({ doc: { seed: 1, ...doc }, resolvedLayers: layers });

// ---- A: the contract
ok('one spinning layer is ONE slot (kind 9), however many marks and variants it holds', () => {
  for (const count of [1, 8, 32, 200]) {
    const c = contract([spinLayer('A', 0.3, count)]);
    assert.equal(c.kinemes.length, 1, `${count} marks`);
    assert.deepEqual(c.kinemes[0], { kind: KINEME_KINDS.rotateSpin, period: 1 / 0.3, amp: 0 });
    assert.ok(c.instances.every((i) => i.kineme === 1));
  }
  const variants = new Set(contract([spinLayer('A', 0.3, 200)]).instances.map((i) => i.kinemePhase));
  assert.equal(variants.size, SPIN_VARIANTS, 'every speed and direction still in play');
});
ok('three rates are three slots; each mark carries its old variant’s period, signed by its direction', () => {
  const c = contract([spinLayer('L0', 0.2), spinLayer('L1', 0.5), spinLayer('L2', 0.9)]);
  assert.equal(c.kinemes.length, 3);
  const revOf = { L0: 0.2, L1: 0.5, L2: 0.9 };
  for (const inst of c.instances) {
    const rev = revOf[inst.layer];
    const v = spinVariant(inst.seedOffset, inst.key);
    const old = spinKineme(rev, v);
    assert.equal(Math.abs(inst.kinemePhase), old.period, `${inst.key}: the variant's period`);
    assert.equal(inst.kinemePhase < 0, old.amp < 0, `${inst.key}: the variant's direction`);
    assert.equal(inst.kinemePhase, spinSignedPeriod(rev, v));
    assert.deepEqual(c.kinemes[inst.kineme - 1], { kind: KINEME_KINDS.rotateSpin, period: 1 / rev, amp: 0 });
  }
});
ok('an asset with its own kineme keeps it on a spinning layer (and its phase stays a phase)', () => {
  const c = contract([spinLayer('A', 0.4, 8)], { assetKineme: { [ids[0]]: 'pulse' } });
  const own = c.instances.filter((i) => i.asset === ids[0]);
  const rest = c.instances.filter((i) => i.asset !== ids[0]);
  assert.ok(own.length > 0 && rest.length > 0);
  for (const o of own) {
    assert.equal(c.kinemes[o.kineme - 1].kind, KINEME_KINDS.pulse);
    assert.ok(o.kinemePhase >= 0 && o.kinemePhase < 1, 'a phase in [0, 1)');
  }
  for (const r of rest) assert.equal(c.kinemes[r.kineme - 1].kind, KINEME_KINDS.rotateSpin);
  assert.equal(c.kinemes.length, 2, 'the pulse and the one spin slot');
});
ok('the shader turns kind 9 by the instance’s signed period, the kind-1 arithmetic', () => {
  for (const line of [
    'else if (kind == 9) {',
    'float sp = max(abs(a_inst4.w), 1e-3);',
    'float sph = fract(u_kinemeTime / sp + a_def.w * ko.z);',
    'kDeg = (a_inst4.w < 0.0 ? -sph : sph) * 360.0;',
  ])
    assert.ok(QUAD_VS.includes(line), line);
});

// ---- B: the CPU reference
ok('rotateSpinPose(signed period) = the old spinPose(variant entry, phase 0), every variant, every time', () => {
  for (const rev of [0.05, 0.3, 1])
    for (let v = 0; v < SPIN_VARIANTS; v++)
      for (const t of [0, 0.37, 1.9, 12.25, 333.3])
        assert.deepEqual(
          rotateSpinPose(rotateSpinKineme(rev), t, spinSignedPeriod(rev, v)),
          spinPose(spinKineme(rev, v), t, 0),
          `rev ${rev} variant ${v} t ${t}`,
        );
});

// ---- C: the real renderer
let skipped = false;
try {
  const { chromium } = await import('playwright');
  const probe = await chromium
    .launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
    .catch((e) => {
      if (/Executable doesn't exist/.test(String(e?.message || e))) {
        skipped = true;
        return null;
      }
      throw e;
    });
  if (probe) await probe.close();
} catch (e) {
  if (/Executable doesn't exist|Cannot find (package|module) 'playwright'/.test(String(e?.message || e)))
    skipped = true;
  else throw e;
}
if (!skipped) {
  const { renderViaGL, closeGlDriver } = await import('./parity/glDriver.mjs');
  /** The same contract in the pre-#2821 encoding: one table entry per (rate, variant), phase 0. */
  const oldEncoding = (c, revOf) => {
    const o = structuredClone(c);
    const table = [];
    const slot = new Map();
    for (const inst of o.instances) {
      const rev = revOf(inst);
      const k = spinKineme(rev, spinVariant(inst.seedOffset, inst.key));
      if (!slot.has(k.id)) {
        slot.set(k.id, table.length + 1);
        table.push({ kind: KINEME_KINDS.spin, period: k.period, amp: k.amp });
      }
      inst.kineme = slot.get(k.id);
      inst.kinemePhase = 0;
    }
    o.kinemes = table;
    return o;
  };
  const OPTS = { width: 400, height: 280, bg: '#e8e4dc' };
  const px = async (c) => (await renderViaGL(c, OPTS)).pixels;
  const differ = (a, b) => {
    let d = 0;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
    return d;
  };
  const results = [];
  try {
    const scenes = [
      [
        'three rates',
        [spinLayer('L0', 0.2, 16), spinLayer('L1', 0.5, 16), spinLayer('L2', 0.9, 16)],
        {},
        (i) => ({ L0: 0.2, L1: 0.5, L2: 0.9 })[i.layer],
      ],
      ['reduced motion', [spinLayer('A', 0.6)], { reducedMotion: true }, () => 0.6 * 0.25],
    ];
    for (const [name, layers, doc, revOf] of scenes)
      for (const t of [0, 0.7, 3.1, 11.9]) {
        const c = contract(layers, { ...doc, kinemeTime: t });
        c.kinemeTime = t;
        const o = oldEncoding(c, revOf);
        const a = await px(c);
        const b = await px(o);
        results.push({
          name,
          t,
          d: differ(a, b),
          slots: [c.kinemes.length, o.kinemes.length],
          moved: t > 0 ? differ(a, results.find((r) => r.name === name)?.rest || a) : 0,
        });
        if (t === 0) results[results.length - 1].rest = a;
      }
    ok('the one-slot frame is the old per-variant frame, byte for byte, at every time', () => {
      for (const r of results) {
        assert.equal(r.d, 0, `${r.name} @ ${r.t}: ${r.d} bytes differ`);
        assert.ok(r.slots[0] < r.slots[1], `${r.name}: ${r.slots[0]} slots, was ${r.slots[1]}`);
      }
      assert.ok(
        results.some((r) => r.moved > 0),
        'the marks actually turn between frames',
      );
    });
  } finally {
    await closeGlDriver();
  }
}

console.log(`rotateSpinSlot.selfcheck: ok (${n} groups${skipped ? ', browser section skipped' : ''})`);
