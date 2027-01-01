// choreoDoorwayFold.selfcheck.mjs — #3081 (CHOREO step 5: fold stage-doorway admission into CHOREO).
// Pins: single shared 16-bar big-move budget across CHOREO + all 4 doorway drivers (loisCutLive,
// trioLive, sceneMovesLive, specialtyLive), Director rest-after-peak gate, oneNotchCap canonical
// identity with capStage, and App.jsx live wiring.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BIG_MOVE_BEATS, createChoreoScore } from '../engine/choreo/score.mjs';
import { admitDoorwayMove, capStage, createRoomGate, oneNotchCap } from './stageDoorway.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n += 1;
  console.log(`  [ok] ${name}`);
};

ok('score.admitPersonaMove shares ONE 16-bar budget across CHOREO moves and doorway moves', () => {
  const score = createChoreoScore();
  score.frame(0, null, 0, 0);
  assert.equal(score.roomForBigMove(), true);

  // Doorway move spends the shared 16-bar budget
  const r1 = score.admitPersonaMove({ by: 'davis', big: true, resting: false, intensity: 'mid' });
  assert.equal(r1.ok, true);
  assert.equal(score.lastBigMoveBy(), 'davis');
  assert.equal(score.roomForBigMove(), false);

  // Second persona cannot dodge the cap on the same stretch
  score.frame(16, null, 0, 16);
  const r2 = score.admitPersonaMove({ by: 'lois', big: true, resting: false, intensity: 'peak' });
  assert.equal(r2.ok, false);
  assert.equal(r2.reason, 'budget');

  // After 16 bars (64 beats), the next persona is admitted cleanly
  score.frame(BIG_MOVE_BEATS, null, 0, BIG_MOVE_BEATS);
  const r3 = score.admitPersonaMove({ by: 'lois', big: true, resting: false, intensity: 'mid' });
  assert.equal(r3.ok, true);
  assert.equal(score.lastBigMoveBy(), 'lois');
});

ok('Director rest-after-peak gate refuses admission without consuming CHOREO budget', () => {
  const score = createChoreoScore();
  score.frame(0, null, 0, 0);
  const gate = createRoomGate();
  gate.hear({ intensity: 'peak', relaxing: true }, 10);

  const blocked = admitDoorwayMove({ by: 'davis', big: true, gate, bar: 12, mayMove: score.takeBigMove });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.reason, 'resting');
  assert.equal(score.roomForBigMove(), true, 'resting refusal did not burn the 16-bar budget');

  // Once rest ends, budget is still intact
  const allowed = admitDoorwayMove({ by: 'davis', big: true, gate, bar: 20, mayMove: score.takeBigMove });
  assert.equal(allowed.ok, true);
  assert.equal(score.lastBigMoveBy(), 'davis');
});

ok('oneNotchCap is the single canonical statement of the one-notch-from-home law', () => {
  assert.equal(capStage, oneNotchCap, 'capStage aliases oneNotchCap directly');
  const ctrl = { notch: 10, step: 1 };
  assert.equal(oneNotchCap(ctrl, 50, 100, 'peak'), 60, 'peak caps at one full notch (10)');
  assert.equal(oneNotchCap(ctrl, 50, 100, 'low'), 56, 'low intensity trims to 0.3 × 2 notches (6)');
});

ok('App.jsx wires takeBigMove into all 4 live persona drivers (trio, loisCut, sceneMoves, specialty)', () => {
  const app = readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');
  const wired = (app.match(/mayMove:\s*takeBigMove/g) || []).length;
  assert.ok(wired >= 4, `App.jsx wires takeBigMove to all 4 persona drivers (found ${wired})`);

  for (const file of ['trioLive.js', 'loisCutLive.js', 'sceneMovesLive.js', 'specialtyLive.js']) {
    const src = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
    assert.ok(src.includes('admitDoorwayMove'), `${file} routes persona move admission through admitDoorwayMove`);
  }
});

console.log(`choreoDoorwayFold.selfcheck: ${n} checks passed`);
