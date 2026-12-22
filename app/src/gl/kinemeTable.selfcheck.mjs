// kinemeTable.selfcheck.mjs — #2821: the kineme table is a 256-slot data texture (it was a 16-slot uniform array).
//
//   A source   the shader reads the table with texelFetch (row 0 = kind, period, amp, fade; row 1 = the stack member),
//              the renderer uploads one RGBA32F KINEME_TABLE_MAX x 2 texture on its own unit, and the cap is 256.
//   B browser  (skipped when no Playwright browser is present) hand-made contracts through the REAL WebGL2 renderer
//              (the parity harness, SwiftShader on CI). A kineme parked at slot 20 — past the old 16 — and at slot 256
//              paints byte for byte the frame the same kineme paints at slot 1, single, stacked and mid-fade; a
//              mark at slot 20 moves (its frame differs from the still mark's); a table that changes between frames
//              uploads (A, B, A on one renderer: the two A frames match and differ from B).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { QUAD_VS } from './shaders.mjs';
import { KINEME_TABLE_MAX } from '../data/kinemes.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---- A: source
ok('the cap is 256 and the shader reads the table texture, never a uniform array', () => {
  assert.equal(KINEME_TABLE_MAX, 256);
  assert.ok(QUAD_VS.includes('uniform highp sampler2D u_kinemeTab;'));
  assert.ok(QUAD_VS.includes('vec4 kt = texelFetch(u_kinemeTab, ivec2(kSlot, 0), 0);'));
  assert.ok(QUAD_VS.includes('vec3 kb = texelFetch(u_kinemeTab, ivec2(kSlot, 1), 0).xyz;'));
  assert.ok(QUAD_VS.includes('float kfw = kt.w;'));
  assert.ok(!/u_kinemeB|u_kinemeF|uniform vec3 u_kineme\[/.test(QUAD_VS), 'no uniform-array table left');
});
ok('the renderer uploads one RGBA32F 256 x 3 texture on its own unit, only when the table changes', () => {
  const src = readFileSync(path.join(HERE, 'renderer.mjs'), 'utf8');
  assert.ok(
    src.includes('gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, KINEME_TABLE_MAX, 3, 0, gl.RGBA, gl.FLOAT, kinemeTab);'),
  );
  assert.ok(src.includes('const KINEME_UNIT = 6;'));
  assert.ok(src.includes("gl.uniform1i(U(quadProg, 'u_kinemeTab'), KINEME_UNIT);"));
  assert.ok(src.includes('if (!same) {'), 'an unchanged table uploads nothing');
  assert.ok(!/u_kinemeB'|u_kinemeF'|'u_kineme'/.test(src), 'no uniform-array upload left');
});

// ---- B: the real renderer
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
  const id = ASSETS.find((a) => (!a.regions || !a.regions.length) && /var\(--ink\)/.test(a.svg || '')).id;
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
              scale: 2.4,
              rotation: 10,
              color: '#203040',
              accent: '#ff4444',
              alpha: 100,
              key: 'a',
              seedOffset: 0,
            },
          ],
        },
      ],
    });
  const FILL = { kind: 3, period: 0.9, amp: 0.2 }; // a pulse no instance plays: it only takes room
  const OSC = { kind: 2, period: 2, amp: 25 };
  /** The one mark plays `k` from `slot` (1-based) of a table `size` long, the rest filler; 0 = still. */
  const at = (k, slot, size = slot) => {
    const c = base();
    c.kinemeTime = 0.7;
    c.kinemes = Array.from({ length: size }, (_, i) => (i === slot - 1 ? k : FILL));
    c.instances[0].kineme = slot;
    c.instances[0].kinemePhase = 0.05; // the osc at phase 0.4 of its swing (0.7 / 2 + 0.05), not its rest at 0.5
    return c;
  };
  const still = () => {
    const c = base();
    c.kinemeTime = 0.7;
    c.kinemes = [OSC];
    return c;
  };
  const OPTS = { width: 400, height: 280, bg: '#e8e4dc' };
  const px = async (c) => (await renderViaGL(c, OPTS)).pixels;
  const differ = (a, b) => {
    let d = 0;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
    return d;
  };
  try {
    const cases = [
      ['single', OSC],
      ['stacked (row 1)', { ...OSC, b: { kind: 5, period: 1.3, amp: 40 } }],
      ['mid-fade (row 0 w)', { ...OSC, b: { kind: 5, period: 1.3, amp: 40 }, f: 0.6 }],
    ];
    const frames = {};
    for (const [name, k] of cases) {
      const one = await px(at(k, 1));
      const twenty = await px(at(k, 20));
      const last = await px(at(k, KINEME_TABLE_MAX));
      frames[name] = one;
      ok(`${name}: slot 20 and slot 256 paint the frame slot 1 paints, byte for byte`, () => {
        assert.equal(differ(twenty, one), 0, `slot 20: ${differ(twenty, one)} bytes differ`);
        assert.equal(differ(last, one), 0, `slot 256: ${differ(last, one)} bytes differ`);
      });
    }
    const rest = await px(still());
    ok('a mark at slot 20 moves: its frame is not the still mark’s, and the stack and fade each change it', () => {
      assert.ok(differ(frames.single, rest) > 0, 'slot 20 moved');
      assert.ok(differ(frames['stacked (row 1)'], frames.single) > 0, 'the stack row reached the shader');
      assert.ok(
        differ(frames['mid-fade (row 0 w)'], frames['stacked (row 1)']) > 0,
        'the fade weight reached the shader',
      );
    });
    // one renderer for the page's life: the upload must follow the table
    const a1 = await px(at(OSC, 20));
    const b = await px(at({ kind: 2, period: 2, amp: -40 }, 20));
    const a2 = await px(at(OSC, 20));
    ok('a table that changes between frames uploads: A, B, A — the A frames match, B differs', () => {
      assert.equal(differ(a1, a2), 0);
      assert.ok(differ(a1, b) > 0);
    });
  } finally {
    await closeGlDriver();
  }
}

console.log(`kinemeTable.selfcheck: ok (${n} groups${skipped ? ', browser section skipped' : ''})`);
