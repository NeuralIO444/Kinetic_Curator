// soundHush.selfcheck.mjs — one part of the music leads while the other reactions fall back (gl/soundHush.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_ROUTES, audioRoutes } from './audioRoutes.mjs';
import { hushRoutes, leadName, leadOf, stillLeads } from './soundHush.mjs';
import { useStore } from '../state/store.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const TABLE = [
  { input: 'beat', target: 'render.scale', depth: 1.2 },
  { input: 'mid', target: 'render.glow', depth: 0.08, by: 'davis' },
  { input: 'band.air', target: 'color.hue', depth: 10 },
];
const P = { depth: 1, scaleMod: 1, alphaMod: 1 };
const LOUD = { beatPulse: 1, bass: 0.8, mid: 0.7, treble: 0.5, rms: 0.6 };

ok('A1 the lead is the part that moves the stage most; one part alone, or none, has nothing to quiet', () => {
  assert.equal(leadOf(TABLE), 'beat');
  assert.equal(leadOf(null), 'beat', 'the default routing');
  assert.equal(leadOf([]), null);
  assert.equal(leadOf([TABLE[0], { input: 'beat', target: 'render.glow', depth: 0.4 }]), null);
  assert.equal(leadOf([TABLE[0], { ...TABLE[1], depth: 0 }]), null);
});
ok('A2 the others fall back by the hush, the lead stays, and the table itself is never written', () => {
  const was = JSON.stringify(TABLE);
  const half = hushRoutes(TABLE, 0.5, 'beat');
  assert.deepEqual(
    half.map((r) => r.depth),
    [1.2, 0.04, 5],
  );
  assert.equal(JSON.stringify(TABLE), was);
  const full = audioRoutes(LOUD, P, hushRoutes(null, 1, 'beat'), null);
  assert.ok(full.scaleMul > 1.3 && full.scaleMul < audioRoutes(LOUD, P, null, null).scaleMul);
});
ok(
  'A3 at rest it is the very same table; a lead that leaves lets nothing snap; the default comes back unchanged',
  () => {
    assert.equal(hushRoutes(TABLE, 0, 'beat'), TABLE);
    assert.equal(hushRoutes(null, 0, 'beat'), null);
    assert.equal(stillLeads(TABLE, 'bass'), false);
    // the lead let go halfway: the others stay where they are instead of snapping back
    assert.deepEqual(hushRoutes(TABLE.slice(1), 0.5, 'beat'), hushRoutes(TABLE, 0.5, 'beat').slice(1));
    assert.equal(hushRoutes(TABLE, 0.5, null), TABLE);
    assert.equal(hushRoutes(TABLE, NaN, 'beat'), TABLE);
    // the first breath of a hush must not jump: the default table and its rows give the same frame
    const [a, b] = [audioRoutes(LOUD, P, null, null), audioRoutes(LOUD, P, hushRoutes(null, 1e-6, 'beat'), null)];
    for (const k of Object.keys(a)) assert.ok(Math.abs(a[k] - b[k]) < 1e-4, k);
    assert.ok(DEFAULT_ROUTES.length > 1);
  },
);
ok('A4 a hush that stands still makes no new table', () => {
  const last = {};
  const one = hushRoutes(TABLE, 0.7, 'beat', last);
  assert.equal(hushRoutes(TABLE, 0.7, 'beat', last), one);
  assert.notEqual(hushRoutes(TABLE, 0.6, 'beat', last), one);
});
ok('B1 it is no part of the document, and it stays in 0..1', () => {
  const S = useStore.getState();
  const routes = JSON.stringify(S.audioRoutes);
  S.setSoundHush(1.08, 'beat');
  assert.deepEqual([useStore.getState().soundHush, useStore.getState().soundLead], [1, 'beat']);
  S.setSoundHush(-0.05);
  assert.deepEqual([useStore.getState().soundHush, useStore.getState().soundLead], [0, 'beat']);
  assert.equal(JSON.stringify(useStore.getState().audioRoutes), routes);
});
ok('B2 the loop reads it, a take records it, and a take without one plays without one', () => {
  const loop = src('./liveLoop.mjs').replace(/\s+/g, ' ');
  assert.ok(loop.includes('hushRoutes(effectiveRoutes(s.audioRoutes, !!synth), soundHush, s.soundLead, lastHush)'));
  assert.ok(loop.includes('{ soundHush, soundLead: s.soundLead }'));
  const back = src('./playback.mjs');
  assert.ok(
    back.includes('out.soundHush = rec.soundHush ?? 0') && back.includes('out.soundLead = rec.soundLead ?? null'),
  );
});
ok('B3 the panel names the lead in plain words', () => {
  assert.deepEqual(['beat', 'level', 'mid', 'band.air'].map(leadName), ['beat', 'loudness', 'mids', 'air']);
});
console.log(`soundHush.selfcheck: ${n} checks passed`);
process.exit(0);
