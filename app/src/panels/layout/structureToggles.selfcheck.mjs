// structureToggles.selfcheck.mjs — #2609: the `overlap` toggle reads STACK (BIG ON TOP / SMALL ON TOP), the words for
// what it does (a draw order). The param key, its values and saved projects are unchanged.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as REG from '../../agentUi/uiRegistry.mjs';

const here = dirname(fileURLToPath(import.meta.url));
let n = 0;
const ok = (name) => console.log(`  ok ${++n} — ${name}`);
const src = readFileSync(join(here, 'StructureToggles.jsx'), 'utf8');

// 1 — the toggle still writes the `overlap` param, on → true, off → false
assert.match(src, /key: 'overlap',\s*\n\s*label: 'stack'/, 'the overlap param wears the STACK label');
assert.match(src, /emit\(Events\.LAYOUT_PARAM, \{ key, value: id === 'on' \}\)/, 'on writes true, off writes false');
ok('the param key and its values are unchanged');

// 2 — the cells say what the draw order does
assert.match(src, /id: 'on',\s*label: 'AS PLACED'/, 'on (today’s default) = the placement order, unsorted');
assert.match(src, /id: 'off',\s*label: 'BIG ON TOP'/, 'off = sorted small-first, so big marks paint last');
// the engine really does sort small-first when overlap is off (so BIG ON TOP is the truth)
const bp = readFileSync(join(here, '../../engine/buildPlacements.js'), 'utf8');
assert.match(
  bp,
  /if \(!layoutParams\.overlap\) \{[\s\S]{0,600}mapped\.sort\(\(a, b\) => a\.scale - b\.scale\)/,
  'off sorts ascending by scale',
);
assert.doesNotMatch(src, /label: 'overlap'/i, 'OVERLAP is DAVIS’s callsign, never this toggle’s label');
ok('the cells read AS PLACED / BIG ON TOP, matching the engine’s sort');

// 3 — the agent UI registry says the same
const ctl = Object.values(REG)
  .filter(Array.isArray)
  .flat()
  .find((c) => c && c.id === 'build.overlap');
assert.ok(ctl, 'the registry keeps the control id');
assert.equal(ctl.label, 'Stack');
assert.match(ctl.does, /Draw order/);
ok('the registry names the control Stack and describes the draw order');

console.log(`structureToggles.selfcheck: OK (${n} checks)`);
