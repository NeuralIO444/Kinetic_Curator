// kinemeParity.selfcheck.mjs — #2822 (Motion Core is law), the browser parity check: every QUAD_VS kineme kind against
// the CPU reference (engine/motionCore/kinemeSources.js), through the REAL renderer.
//
// For each kind, at several motion times, one mark is drawn twice on the real WebGL2 renderer (the parity harness,
// SwiftShader on CI):
//   GPU   the mark plays the kineme (its slot, phase and the frame's kinemeTime) — the shader moves it;
//   CPU   the mark stands still, with the CPU reference pose at that time baked into its static transform (rotation +
//         dRot, scale x sx/sy, position + dx/dy, opacity 0 when dAlpha is -1).
// The two must paint the same picture: at most a sliver of edge texels may differ (float rounding between the shader's
// radians(rot + kDeg) and a pre-summed rotation), and a WRONG pose — the CPU pose a quarter period off — must differ
// far more, so a near match means something. The kinds a case covers must be every kind in KINEME_KINDS: a new kind
// without a CPU reference and a parity case fails here.
//
// Beat clock BC7 (#2819): the same cases again with `kinemeOrigins` (clock law 5, the phases worked out in double on the CPU),
// at the same times and a week later. A week in, the picture must still be the CPU reference's; the raw float32 clock's is not.
import assert from 'node:assert/strict';
import { KINEME_KINDS } from '../data/kinemes.js';
import {
  spinPose,
  oscPose,
  pulsePose,
  blinkPose,
  bobPose,
  scatterPose,
  orbitPose,
  assemblePose,
  rotateSpinPose,
} from '../engine/motionCore/kinemeSources.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const BOX = 200; // the whole mark's quad box (scale 2 x 100): orbit's radius unit when a_brk.x is 0
const BRK = [70, 25]; // a whole mark's break-up vector for scatter / assemble (scene units)
// [kind name, kineme record, phase, times, extra { brk, trig, signed }, pose(k, t, phase)]
const CASES = [
  ['spin', { kind: 'spin', period: 3, amp: 0 }, 0.1, [0.4, 1.3, 2.2]],
  ['spin', { kind: 'spin', period: 2.5, amp: -1 }, 0.3, [0.5, 1.7]], // reversed
  ['osc', { kind: 'osc', period: 2, amp: 25 }, 0.05, [0.3, 0.9, 1.6]],
  ['pulse', { kind: 'pulse', period: 1.5, amp: 0.25 }, 0.1, [0.2, 0.7, 1.1]],
  ['blink', { kind: 'blink', period: 1, amp: 0.5 }, 0.2, [0.1, 0.45]], // one visible, one hidden
  ['bob', { kind: 'bob', period: 1.7, amp: 30 }, 0.15, [0.3, 1.0]],
  ['scatter', { kind: 'scatter', period: 2, amp: 0.8 }, 0.2, [0.2, 0.5], { brk: BRK }],
  ['orbit', { kind: 'orbit', period: 3, amp: 0.2 }, 0.3, [0.4, 1.2, 2.0]],
  ['orbit', { kind: 'orbit', period: 3, amp: -0.2 }, 0.6, [0.9]], // the other way round
  ['assemble', { kind: 'assemble', period: 1.6, amp: 0.6 }, 0.25, [0.9, 1.3], { brk: BRK, trig: [-1e30, 0.5] }],
  ['rotateSpin', { kind: 'rotateSpin', period: 1, amp: 0 }, null, [0.6, 2.9], { signed: -1.75 }], // #2821
];
const POSE = {
  spin: (k, t, p) => spinPose(k, t, p),
  osc: (k, t, p) => oscPose(k, t, p),
  pulse: (k, t, p) => pulsePose(k, t, p),
  blink: (k, t, p) => blinkPose(k, t, p),
  bob: (k, t, p) => bobPose(k, t, p),
  scatter: (k, t, p, x) => scatterPose(k, t, p, x.brk),
  orbit: (k, t, p) => orbitPose(k, t, p, [BOX, 0]),
  assemble: (k, t, p, x) => assemblePose(k, t, p, x.brk, x.trig),
  rotateSpin: (k, t, p, x) => rotateSpinPose(k, t, x.signed),
};

ok('every kineme kind has a CPU reference and a parity case (a new kind must bring both)', () => {
  assert.deepEqual([...new Set(CASES.map((c) => c[0]))].sort(), Object.keys(KINEME_KINDS).sort());
  for (const name of Object.keys(KINEME_KINDS)) assert.equal(typeof POSE[name], 'function', name);
});

// ---- the real renderer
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
  const { buildSceneContract } = await import('./sceneContract.js');
  const { ASSETS } = await import('../data/assets/index.js');
  const id = ASSETS.find(
    (a) =>
      (!a.regions || !a.regions.length) && /var\(--ink\)/.test(a.svg || '') && !/var\(--accent\)/.test(a.svg || ''),
  )?.id;
  assert.ok(id, 'a plain ink mark in the catalogue');
  const base = () =>
    buildSceneContract({
      doc: { seed: 1 },
      resolvedLayers: [
        {
          id: 'A',
          isFx: false,
          items: [
            {
              assetId: id,
              x: 200,
              y: 140,
              scale: 2,
              rotation: 12,
              color: '#203040',
              accent: '#203040',
              alpha: 100,
              key: 'a',
              seedOffset: 0,
            },
          ],
        },
      ],
    });
  const gpu = (k, t, phase, x) => {
    const c = base();
    const inst = c.instances[0];
    c.kinemeTime = t;
    c.kinemes = [{ kind: KINEME_KINDS[k.kind], period: k.period, amp: k.amp }];
    inst.kineme = 1;
    inst.kinemePhase = x.signed !== undefined ? x.signed : phase;
    if (x.brk) inst.brk = x.brk;
    if (x.trig) c.kinemeBreak = x.trig;
    return c;
  };
  const cpu = (pose) => {
    const c = base();
    const inst = c.instances[0];
    inst.rotation += pose.dRot || 0;
    inst.scaleX *= pose.sx ?? 1;
    inst.scaleY *= pose.sy ?? 1;
    inst.x += pose.dx || 0;
    inst.y += pose.dy || 0;
    if (pose.dAlpha === -1) inst.opacity = 0;
    return c;
  };
  const OPTS = { width: 400, height: 280, bg: '#e8e4dc' };
  const px = async (c) => (await renderViaGL(c, OPTS)).pixels;
  /** Texels (RGBA quads) whose largest channel difference exceeds 24 — a hard edge moved, not a rounding shade. */
  const moved = (a, b) => {
    let d = 0;
    for (let i = 0; i < a.length; i += 4) {
      const m = Math.max(
        Math.abs(a[i] - b[i]),
        Math.abs(a[i + 1] - b[i + 1]),
        Math.abs(a[i + 2] - b[i + 2]),
        Math.abs(a[i + 3] - b[i + 3]),
      );
      if (m > 24) d++;
    }
    return d;
  };
  const rows = [];
  const WEEK_S = 7 * 86400;
  const week = [];
  const stacks = [];
  try {
    const rest = await px(base());
    for (const [name, k, phase, times, extra = {}] of CASES) {
      for (const t of times) {
        const pose = POSE[name](k, t, phase, extra);
        const g = await px(gpu(k, t, phase, extra));
        const c = await px(cpu(pose));
        // a wrong pose: a quarter period later (rotateSpin: a quarter of its own period); a one-shot, later on its ease
        const per = extra.signed !== undefined ? Math.abs(extra.signed) : k.period;
        const wrongPose = POSE[name](k, t + per * 0.25, phase, extra);
        const w = await px(cpu(wrongPose));
        rows.push({
          name,
          t,
          amp: k.amp,
          diff: moved(g, c),
          wrong: moved(g, w),
          fromRest: moved(g, rest),
          pose,
        });
        // BC7: a whole number of cycles later, about a week in (a one-shot: its trigger is that much later too)
        const later = Math.round(WEEK_S / per) * per;
        const far = extra.trig ? { ...extra, trig: extra.trig.map((v) => (v > -1e29 ? v + later : v)) } : extra;
        const soon = await px({ ...gpu(k, t, phase, extra), kinemeOrigins: true });
        const origins = await px({ ...gpu(k, t + later, phase, far), kinemeOrigins: true });
        const raw = await px(gpu(k, t + later, phase, far));
        week.push({ name, t, soon: moved(soon, c), diff: moved(origins, c), raw: moved(raw, c) });
      }
    }
    // BC7: a stack's second member has its own origin (row 2's second number)
    for (const [kind, amp] of [
      ['spin', -1],
      ['pulse', 0.25],
      ['scatter', 0.8],
      ['orbit', 0.2],
    ]) {
      const c = gpu({ kind: 'osc', period: 2, amp: 25 }, 0.9, 0.2, kind === 'scatter' ? { brk: BRK } : {});
      c.kinemes[0].b = { kind: KINEME_KINDS[kind], period: 1.7, amp };
      const single = { ...c, kinemes: [{ ...c.kinemes[0], b: undefined }] };
      const plain = await px(c);
      stacks.push({
        kind,
        diff: moved(plain, await px({ ...c, kinemeOrigins: true })),
        moves: moved(plain, await px(single)),
      });
    }
    ok('BC7: phases from the CPU paint the reference picture, now and a week in; the raw clock drifts', () => {
      for (const r of week) {
        assert.ok(r.soon <= 16, `${r.name} @ ${r.t}: ${r.soon} texels off with CPU phases`);
        assert.ok(r.diff <= 16, `${r.name} @ ${r.t} + a week: ${r.diff} texels off with CPU phases`);
      }
      console.log(`  a week in, raw clock: ${week.map((r) => `${r.name} ${r.raw}`).join(', ')} texels off`);
      assert.ok(week.filter((r) => r.raw > 16).length >= 3, 'the raw float32 clock is off a week in');
      for (const s of stacks) {
        assert.ok(s.diff <= 16, `second member ${s.kind}: ${s.diff} texels`);
        assert.ok(s.moves > 100, `second member ${s.kind} moves the mark (${s.moves})`);
      }
    });
    for (const r of rows)
      console.log(
        `  ${r.name} amp ${r.amp} t ${r.t}: gpu vs cpu ${r.diff} texels, vs a wrong pose ${r.wrong}, vs rest ${r.fromRest}`,
      );
    ok('the shader moves every kind exactly as the CPU reference says, at every time', () => {
      for (const r of rows) {
        assert.ok(r.diff <= 16, `${r.name} @ ${r.t}: ${r.diff} texels differ from the CPU pose`); // measured: 0 on every case (SwiftShader)
        if (r.wrong > 0)
          assert.ok(r.diff * 5 < r.wrong, `${r.name} @ ${r.t}: ${r.diff} is not far below a wrong pose's ${r.wrong}`);
      }
    });
    ok('the cases move: every kind leaves rest at some time (a still case would prove nothing)', () => {
      for (const name of Object.keys(KINEME_KINDS))
        assert.ok(
          rows.some((r) => r.name === name && r.fromRest > 100),
          `${name} never left rest`,
        );
    });
  } finally {
    await closeGlDriver();
  }
}

console.log(`kinemeParity.selfcheck: ok (${n} groups${skipped ? ', browser section skipped' : ''})`);
