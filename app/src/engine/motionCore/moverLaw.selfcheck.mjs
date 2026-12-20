// moverLaw.selfcheck.mjs — #2822 part 2 (Motion Core is law; Matt, 2026-12-20): every mover registers.
//
// "A mover" for this law (Matt's ruling): every kineme KIND (data/kinemes.js KINEME_KINDS) and every library kineme,
// stack and phrase (KINEMES, KINEME_STACKS, KINEME_PHRASES). Each must be a registered Motion Core source, and each
// kind must carry the whole chain: a CPU pose in engine/motionCore/kinemeSources.js, a branch in the shader
// (gl/shaders.mjs QUAD_VS `kind == N`), and a parity case on the real renderer (gl/kinemeParity.selfcheck.mjs). A new
// kind or a new library entry that skips any link fails here, by name. Other families (gaits, linkages, drivers,
// transports) join the law as they migrate (A2.1–A2.4, #2823–#2826).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { KINEMES, KINEME_STACKS, KINEME_PHRASES, KINEME_KINDS } from '../../data/kinemes.js';
import { listMotionSources } from './index.js';
import { kinemePose, kinemeSourceId, phraseSourceId } from './kinemeSources.js';
import { QUAD_VS } from '../../gl/shaders.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const registered = new Map(listMotionSources().map((s) => [s.id, s]));

ok('kind codes are 1..N, one code per kind, so a new kind takes the next code', () => {
  const codes = Object.values(KINEME_KINDS).sort((a, b) => a - b);
  assert.deepEqual(
    codes,
    codes.map((_, i) => i + 1),
  );
});
ok('every kind has a CPU pose (kinemeSources) — an unknown kind would throw', () => {
  for (const name of Object.keys(KINEME_KINDS)) {
    const p = kinemePose({ kind: name, period: 2, amp: 0.5 }, 0.7, 0.1, [10, 0], [-1e30, 0]);
    for (const k of Object.keys(p)) assert.ok(Number.isFinite(p[k]), `${name}: ${k} is a number`);
  }
});
ok('every kind has a shader branch: QUAD_VS dispatches each code, for the single kineme', () => {
  const at = QUAD_VS.indexOf('int kind = int(km.x + 0.5);');
  assert.ok(at > 0, 'the dispatch');
  const body = QUAD_VS.slice(at, QUAD_VS.indexOf('float kfw = kt.w;', at));
  for (const [name, code] of Object.entries(KINEME_KINDS))
    assert.ok(new RegExp(`kind == ${code}\\)`).test(body), `${name} (${code}): no shader branch`);
});
ok('every kind has a real-renderer parity case (gl/kinemeParity.selfcheck.mjs)', () => {
  const parity = readFileSync(new URL('../../gl/kinemeParity.selfcheck.mjs', import.meta.url), 'utf8');
  assert.ok(
    parity.includes('assert.deepEqual([...new Set(CASES.map((c) => c[0]))].sort(), Object.keys(KINEME_KINDS).sort());'),
    'the parity suite pins its coverage to KINEME_KINDS',
  );
  for (const name of Object.keys(KINEME_KINDS)) assert.ok(parity.includes(`['${name}', {`), `${name}: no parity case`);
  const manifest = readFileSync(new URL('../../../selfcheck.manifest', import.meta.url), 'utf8');
  assert.ok(/^node src\/gl\/kinemeParity\.selfcheck\.mjs$/m.test(manifest), 'the parity suite runs in CI');
});
ok('every library kineme, stack and phrase is a registered Motion Core source', () => {
  const missing = [
    ...KINEMES.map((k) => kinemeSourceId(k.id)),
    ...KINEME_STACKS.map((s) => kinemeSourceId(s.id)),
    ...KINEME_PHRASES.map((p) => phraseSourceId(p.id)),
  ].filter((id) => !registered.has(id));
  assert.deepEqual(missing, []);
  assert.ok(KINEMES.length > 0 && KINEME_STACKS.length > 0 && KINEME_PHRASES.length > 0, 'the library is non-empty');
});
ok('the registered kineme sources are exactly the library — nothing registers under a name the library lacks', () => {
  const lib = new Set([
    ...KINEMES.map((k) => kinemeSourceId(k.id)),
    ...KINEME_STACKS.map((s) => kinemeSourceId(s.id)),
    ...KINEME_PHRASES.map((p) => phraseSourceId(p.id)),
  ]);
  const extra = [...registered.keys()].filter((id) => /^kineme(-phrase)?:/.test(id) && !lib.has(id));
  assert.deepEqual(extra, []);
});

console.log(`moverLaw.selfcheck: ok (${n} checks)`);
