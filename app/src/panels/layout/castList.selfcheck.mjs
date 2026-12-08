// node src/panels/layout/castList.selfcheck.mjs
// #2606 (Casting C11) — the Cast list panel: rows as data (counts match the stage; disabled rows say why), and the skin
// over them (mounted at the top of BUILD ② CAST; writes nothing but through the bus).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { castListRows } from './castList.mjs';
import { EMPTY_HAND, toggleLock, toggleMute } from '../../engine/castHand.js';

const here = dirname(fileURLToPath(import.meta.url));
const read = (rel) => readFileSync(join(here, rel), 'utf8');
let n = 0;
const ok = (m) => console.log(`  ok ${++n} — ${m}`);

const H = (slot, kind) => ({ slot, kind, assetId: `a-${slot}`, x: 1, y: 1, scale: 1, room: 0.3 });
const CAST = {
  v: 1,
  lead: 'h0',
  heroes: [H('h0', 'construct'), H('h1', 'creature'), H('h2', 'beast'), H('h3', 'type')],
  zones: [],
};

{
  const rows = castListRows({ cast: CAST, marks: 41, hand: EMPTY_HAND });
  assert.deepEqual(
    rows.map((r) => r.label),
    ['LEAD', 'HEROES', 'TYPE', 'CONSTRUCTS', 'CREATURES', 'BEASTS', 'MARKS'],
  );
  assert.deepEqual(
    rows.map((r) => r.count),
    [1, 4, 1, 1, 1, 1, 41],
    'counts match the stage',
  );
  assert.deepEqual(
    castListRows({ cast: null, marks: 0, hand: null }).map((r) => r.count),
    [0, 0, 0, 0, 0, 0, 0],
    'no cast, nothing counted',
  );
  ok('seven rows in the spec’s order; every count is the stage’s');
}
{
  const rows = castListRows({ cast: CAST, marks: 3, hand: EMPTY_HAND });
  const by = Object.fromEntries(rows.map((r) => [r.row, r]));
  assert.deepEqual(
    [by.lead.canMute, by.marks.canMute, by.marks.canLock, by.type.canLock],
    [false, false, false, false],
  );
  for (const r of rows) {
    if (!r.canMute) assert.ok(r.whyMute.length > 8, `${r.row}: a disabled mute says why`);
    if (!r.canLock) assert.ok(r.whyLock.length > 8, `${r.row}: a disabled lock says why`);
  }
  ok('rows with no honest mute or lock say why — never a silent absence');
}
{
  let hand = toggleMute(EMPTY_HAND, 'beast');
  hand = toggleLock(hand, 'creature', CAST);
  const by = Object.fromEntries(castListRows({ cast: CAST, marks: 0, hand }).map((r) => [r.row, r]));
  assert.equal(by.beast.muted, true);
  assert.equal(by.creature.locked, true);
  assert.deepEqual(by.creature.slots, ['h1'], 'a lock emits the row’s hero slots');
  assert.equal(by.construct.locked, false);
  ok('mute and lock state come off the hand; a lock carries its row’s slots');
}
{
  const jsx = read('CastList.jsx');
  assert.ok(
    /Events\.CAST_MUTE/.test(jsx) && /Events\.CAST_LOCK/.test(jsx) && /Events\.CAST_TOGGLE/.test(jsx),
    'rides the bus',
  );
  assert.ok(!/setState|getState\(\)\.(toggle|set)/.test(jsx), 'the panel never writes the store directly');
  assert.ok(
    /aria-pressed/.test(jsx) && jsx.includes('className={`te-cell') && jsx.includes("' sel'"),
    'te-cell language, discrete = ink',
  );
  const build = read('../BuildPanel.jsx');
  const i = build.indexOf('title="Cast"');
  assert.ok(
    i > 0 && build.indexOf('<CastList />', i) > 0 && build.indexOf('<CastList />', i) < build.indexOf('<LayerStack', i),
    'at the top of ② CAST',
  );
  assert.ok(build.indexOf('<CastList />', i) < build.indexOf('<ShapesShelf', i), 'above the shapes shelf');
  ok('the skin: te-cell buttons that emit on the bus, mounted at the top of BUILD ② CAST');
}
console.log(`castList.selfcheck: ${n} checks ok`);
