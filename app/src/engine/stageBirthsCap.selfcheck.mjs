// stageBirthsCap.selfcheck.mjs — #2615: stage births are capped; the oldest unenabled ones leave; an enabled birth is
// never dropped; nothing is dropped while a take records. Audit docs/design/stage-reachability-audit-2026-11-30.md §1 R4.
import assert from 'node:assert/strict';
import { capStageBirths, STAGE_BIRTHS_CAP, poolWithBirths } from './kineticBirths.mjs';
import { setBirthTap, isBirthTapLive } from '../curator/birthRecord.mjs';
import { useStore } from '../state/store.js';

let n = 0;
const ok = (name) => console.log(`  ok ${++n} — ${name}`);
const birth = (i) => ({ record: { id: `cr-${i}` }, tile: { id: `user:cr-${String(i).padStart(8, '0')}` } });

// 1 — the pure cap
{
  const under = Array.from({ length: STAGE_BIRTHS_CAP }, (_, i) => birth(i));
  assert.equal(capStageBirths(under, {}), under, 'at the cap: the same array');
  const over = Array.from({ length: STAGE_BIRTHS_CAP + 10 }, (_, i) => birth(i));
  const enabled = { [over[0].tile.id]: true, [over[3].tile.id]: true };
  const out = capStageBirths(over, enabled);
  assert.equal(out.length, STAGE_BIRTHS_CAP, 'over the cap: cut to the cap');
  assert.ok(out.includes(over[0]) && out.includes(over[3]), 'enabled births are never dropped');
  assert.deepEqual(
    over.filter((b) => !out.includes(b)).map((b) => b.record.id),
    ['cr-1', 'cr-2', 'cr-4', 'cr-5', 'cr-6', 'cr-7', 'cr-8', 'cr-9', 'cr-10', 'cr-11'],
    'the oldest unenabled births leave, in order',
  );
  assert.equal(capStageBirths(over, {}, { recording: true }), over, 'while a take records: nothing is dropped');
  const allOn = Object.fromEntries(over.map((b) => [b.tile.id, true]));
  assert.equal(capStageBirths(over, allOn), over, 'nothing droppable: the same array');
  ok('the cap drops the oldest unenabled births, keeps enabled ones, and holds while a take records');
}

// 2 — the presses stay under the cap (the measured growth: 362 births after 60 rolls)
{
  const S = () => useStore.getState();
  useStore.setState({ seed: 0x2615, stageBirths: [], stageDealPress: 0, kineticBirthPress: 0 });
  assert.equal(isBirthTapLive(), false, 'no take recording');
  for (let i = 0; i < 20; i++) (i % 2 ? S().kineticRoll : S().kineticLookPass)();
  const births = S().stageBirths || [];
  assert.ok(
    births.length <= STAGE_BIRTHS_CAP,
    `20 presses stand ≤ ${STAGE_BIRTHS_CAP} births (measured ${births.length})`,
  );
  for (const b of births) assert.ok(b.tile && b.tile.id, 'every standing birth keeps its tile');
  const enabledBirths = births.filter((b) => S().enabledAssets[b.tile.id]);
  assert.ok(enabledBirths.length > 0, 'the newest dealt creatures stand enabled');
  const pool = poolWithBirths(S().customAssets || [], births);
  for (const b of enabledBirths) assert.ok(pool.includes(b.tile), 'every enabled birth is in the stage pool');
  ok('20 presses stay under the cap with every enabled birth standing in the pool');
}

// 3 — while a take records, the presses drop nothing
{
  const S = () => useStore.getState();
  const before = (S().stageBirths || []).length;
  setBirthTap(() => {});
  for (let i = 0; i < 4; i++) S().kineticRoll();
  setBirthTap(null);
  assert.ok((S().stageBirths || []).length > before, 'recording: births only grow');
  ok('a recording take holds every birth (a kept take can bank any of them)');
}

console.log(`stageBirthsCap.selfcheck: OK (${n} checks)`);
