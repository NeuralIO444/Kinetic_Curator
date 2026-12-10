// layerRows.selfcheck.mjs — #2607: the between-layer rows moved out of ① LAYOUT into ② CAST, beside the layer
// stack, and show only when the layer they need exists; a hidden group is named by one quiet line.
// #2474 added the seventh row (MATH) under the same law — the counts below moved with it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LAYER_ROW_GROUPS, visibleLayerRows, layerRowsHint } from './layerRows.mjs';

let n = 0;
const ok = (name) => console.log(`  ok ${++n} — ${name}`);
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

// 1 — which rows stand
{
  assert.deepEqual(visibleLayerRows({}), [], 'no pattern, no FX: no rows');
  assert.deepEqual(visibleLayerRows({ hasGround: true }), [...LAYER_ROW_GROUPS.ground]);
  assert.deepEqual(visibleLayerRows({ hasWeather: true }), ['weatherAir']);
  assert.deepEqual(visibleLayerRows({ hasRift: true }), ['riftShear']);
  assert.deepEqual(visibleLayerRows({ hasMath: true }), ['dishMath']);
  assert.equal(
    visibleLayerRows({ hasGround: true, hasWeather: true, hasRift: true, hasMath: true }).length,
    7,
    'all seven',
  );
  ok('each row group stands only with the layer it needs');
}

// 2 — the hint names what wakes the hidden groups, and goes quiet when all stand
{
  assert.match(layerRowsHint({}), /GROUND · EDGE · SHADOW · SNAP with a PATTERN layer below/);
  assert.match(layerRowsHint({}), /WEATHER with an FX HAZE above/);
  assert.match(layerRowsHint({}), /RIFT with an FX TEAR above/);
  assert.match(layerRowsHint({}), /MATH with a MATH layer above/);
  assert.doesNotMatch(layerRowsHint({ hasGround: true }), /PATTERN/);
  assert.equal(layerRowsHint({ hasGround: true, hasWeather: true, hasRift: true, hasMath: true }), '');
  ok('one quiet line names each hidden group, and none when every row stands');
}

// 3 — the move: out of LayoutSliders, into LayerRows beside the stack in ② CAST
{
  const layout = read('./LayoutSliders.jsx');
  const rows = read('./LayerRows.jsx');
  const panel = read('../BuildPanel.jsx');
  for (const label of ['GROUND', 'EDGE', 'SHADOW', 'SNAP', 'WEATHER', 'RIFT', 'MATH']) {
    assert.ok(!layout.includes(`label="${label}"`), `${label} left ① LAYOUT`);
    assert.ok(rows.includes(`label="${label}"`), `${label} stands in LayerRows`);
  }
  for (const key of Object.values(LAYER_ROW_GROUPS).flat()) {
    assert.ok(rows.includes(`set('${key}'`), `${key} still writes its own param`);
    assert.ok(rows.includes(`lock('${key}')`), `${key} keeps its lock`);
  }
  for (const gate of ['hasGround && (', 'hasWeather && (', 'hasRift && (', 'hasMath && ('])
    assert.ok(rows.includes(gate), `rows gated: ${gate}`);
  const cast = panel.slice(panel.indexOf('title="Cast"'), panel.indexOf('title="Motion & Behavior"'));
  assert.ok(/<LayerStack \/>\s*<LayerRows /.test(cast), 'LayerRows sits right under the layer stack in ② CAST');
  ok('the rows moved from ① LAYOUT to ② CAST, params and locks unchanged');
}

console.log(`layerRows.selfcheck: OK (${n} checks)`);
