// reducedMotionSpin.selfcheck.mjs — #2905: under the OS reduced-motion setting, ROTATE spin turns at a quarter of its
// rate, plain marks and figures together (Matt, 2026-12-18). Off (the default) is byte-identical.
//
// Pinned on buildSceneContract output:
//   · a plain mark's spin kineme period is exactly 4× under reducedMotion (same variant, same direction);
//   · a spinning figure turns by the angle of the quartered rate (engine/figureSpin.mjs reads the same rev/s);
//   · without reducedMotion the contract is what it was: the plain mark keeps the full-rate period;
//   · the constant is read in one place (the layer's rev/s), so the two can never drift apart.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSceneContract, REDUCED_MOTION_SPIN } from './sceneContract.js';
import { spinKineme, spinVariant, KINEME_KINDS } from '../data/kinemes.js';
import { sourceRecord } from '../engine/creatureBreed.js';
import { creatureTile } from '../engine/creatureAssembler.js';
import { sanitizeOverlay } from '../assets/overlay.js';
import { ASSETS } from '../data/assets/index.js';
import { COMPOSITION_PRESETS } from '../data/presets.js';
import { VOICE_DECK } from '../data/voiceDeck.js';
import { figureSpinDeg, isFigureSpinMember } from '../engine/figureSpin.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const mark = (assetId, key, x, y, seedOffset) => ({
  assetId,
  x,
  y,
  scale: 2,
  rotation: 0,
  key,
  color: '#1b1b1b',
  accent: '#e8553a',
  alpha: 100,
  seedOffset,
});
const REV = 0.5;
const stage = ({ reducedMotion, t = 0, customAssets = [], items }) =>
  buildSceneContract({
    doc: { seed: 7, customAssets, kinemeTime: t, ...(reducedMotion ? { reducedMotion: true } : {}) },
    resolvedLayers: [{ id: 'L', isFx: false, items, layoutParams: { rotateSpin: REV } }],
  });
// #2821: a plain mark's spin is the layer's one rotateSpin slot; its own period and direction ride its phase float as a
// signed period — read back here as the { period, amp } spinKineme would give (amp -1 = the other way).
const plainKineme = (c) => {
  const p = c.instances.find((i) => i.key === 'plain');
  assert.ok(Number.isInteger(p.kineme) && p.kineme >= 1, 'the plain mark spins');
  assert.equal(c.kinemes[p.kineme - 1].kind, KINEME_KINDS.rotateSpin);
  return { period: Math.abs(p.kinemePhase), amp: p.kinemePhase < 0 ? -1 : 0 };
};

ok('the constant is a quarter', () => assert.equal(REDUCED_MOTION_SPIN, 0.25));

ok('plain marks: reduced motion makes the spin period exactly 4x, same direction', () => {
  const items = [mark('geo_tri_01', 'plain', 500, 300, 1)];
  const full = plainKineme(stage({ reducedMotion: false, items }));
  const slow = plainKineme(stage({ reducedMotion: true, items }));
  const v = spinVariant(1, 'plain');
  assert.equal(full.period, spinKineme(REV, v).period, 'off: the full-rate period, as before');
  assert.equal(slow.period, spinKineme(REV * REDUCED_MOTION_SPIN, v).period);
  assert.ok(Math.abs(slow.period - full.period * 4) < 1e-9, `${slow.period} vs 4 × ${full.period}`);
  assert.equal(slow.amp, full.amp, 'direction unchanged');
});

ok('figures: a spinning creature turns by the quartered angle, the same rate as the plain mark beside it', () => {
  const rec = sourceRecord(
    {
      kind: 'assembly',
      assetId: 'org_blob_01',
      points: [
        { x: 50, y: 5, role: 'H' },
        { x: 10, y: 60, role: 'L' },
        { x: 90, y: 60, role: 'L' },
      ],
      lookId: COMPOSITION_PRESETS[0].id,
      voiceId: VOICE_DECK[0].id,
    },
    11,
  );
  const tile = sanitizeOverlay([
    creatureTile(
      rec,
      ASSETS.find((a) => a.id === rec.body),
    ),
  ])[0];
  const items = [mark(tile.id, 'C', 300, 300, 3)];
  const T = 1.3;
  const rest = stage({ reducedMotion: true, t: 0, customAssets: [tile], items }).instances.filter((i) =>
    isFigureSpinMember(i.key, 'C'),
  );
  const live = stage({ reducedMotion: true, t: T, customAssets: [tile], items }).instances.filter((i) =>
    isFigureSpinMember(i.key, 'C'),
  );
  assert.ok(rest.length > 1, 'fixture: body + parts');
  const want = figureSpinDeg({ seedOffset: 3, key: 'C' }, REV * REDUCED_MOTION_SPIN, T);
  const fullRate = figureSpinDeg({ seedOffset: 3, key: 'C' }, REV, T);
  assert.ok(Math.abs(want - fullRate) > 1, 'fixture: the quartered angle differs from the full-rate one');
  const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
  for (let k = 0; k < rest.length; k++) {
    assert.ok(Math.abs(wrap(live[k].rotation - rest[k].rotation - want)) < 0.002, `${rest[k].key}`);
  }
});

ok('read in one place: the layer rev/s line applies the constant; nothing else names it', () => {
  const src = readFileSync(new URL('./sceneContract.js', import.meta.url), 'utf8');
  assert.equal(src.split('REDUCED_MOTION_SPIN').length - 1, 2, 'declared once, applied once');
  assert.ok(
    src.includes(
      'const layerSpin = spinOf(rl.layoutParams?.rotateSpin) * (doc && doc.reducedMotion ? REDUCED_MOTION_SPIN : 1);',
    ),
  );
});

console.log(`reducedMotionSpin selfcheck: ${n} passed`);
