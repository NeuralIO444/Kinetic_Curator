// node src/curator/personaAdjustGateEquivalence.selfcheck.mjs
// #2362 slice 2 — the gate-closed equivalence proof, in the tree.
// THE CLAIM (re-scoped 2026-12-08): with the per-persona adjust gate closed, the probed outputs match main before
// slice 2 (ff61da93), except two version stamps: the action record's (slice 3, 1 to 2) and the taste file's
// features version (#2707, 4 to 5).
//   1. the gate is closed for both personas on the probe's taste, and the ranker hands back rules order
//   2. the probe is not vacuous: every path it names produced something
//   3. the probe's output is byte-identical to the pinned fixture
//   4. the fixture with the version stamp put back to 1 hashes to the output of the same probe at ff61da93
// To re-derive the baseline: copy personaAdjustGateEquivalence.probe.mjs into a worktree of ff61da93 and hash
// serializeProbe(probeGateClosed()). A deliberate change to a probed path is a re-ruling of the claim, not a re-pin.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { probeGateClosed, serializeProbe } from './personaAdjustGateEquivalence.probe.mjs';
import { personaAdjustGateState, rankPersonaAdjustments } from './tasteHead.js';

const BASELINE_SHA256 = 'b2a0f1035eb34178e9b3b6a1c3ea0f163332b0ac4fb641d13bebc8cb478d3270';

let checks = 0;
const ok = (name) => {
  checks++;
  console.log(`  ok ${checks} — ${name}`);
};

const out = probeGateClosed();
const { taste } = out.validate;

const gate = personaAdjustGateState(taste);
for (const persona of ['lois', 'davis']) {
  assert.equal(gate[persona].earnedIn, false, `${persona} gate is shut`);
  const candidates = [
    { parameter: 'layout.count', before: 10, after: 12 },
    { parameter: 'layout.count', before: 12, after: 10 },
  ];
  assert.deepEqual(rankPersonaAdjustments(taste, persona, candidates), candidates, `${persona} keeps rules order`);
}
ok('the adjust gate is closed for both personas; the ranker returns rules order');

assert.equal(out.validate.ok, true);
for (const section of ['personas', 'kdeal', 'poemfit', 'queenTiming']) assert.ok(taste[section], `${section} loaded`);
assert.ok(out.steering?.davis?.solo, 'a steering head earned in');
assert.equal(typeof out.queen, 'number');
assert.ok(out.poem, 'poem-fit made a request');
assert.equal(out.actions.actions.length, 2);
assert.equal(out.band.length, 4);
assert.ok(
  out.band.every((step) => step.turns.length > 0),
  'the band played every phrase',
);
ok('every probed path produced output');

const pinned = readFileSync(new URL('./personaAdjustGateEquivalence.selfcheck.fixture.json', import.meta.url), 'utf8');
assert.equal(serializeProbe(out), pinned);
ok('probe output is byte-identical to the pinned fixture');

const atBaseline = JSON.parse(pinned);
assert.equal(atBaseline.actions.version, 2, "slice 3's record version");
atBaseline.actions.version = 1;
assert.equal(atBaseline.validate.taste.featuresVersion, 5, "#2707's feature version");
atBaseline.validate.taste.featuresVersion = 4;
assert.equal(createHash('sha256').update(serializeProbe(atBaseline)).digest('hex'), BASELINE_SHA256);
ok('apart from the two version stamps, the fixture equals the output at ff61da93');

console.log(`personaAdjustGateEquivalence: ${checks} checks passed`);
