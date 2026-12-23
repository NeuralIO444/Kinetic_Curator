// moreModes.selfcheck.mjs — #2608: the MORE ▸ tile and the modes behind it.
import assert from 'node:assert/strict';
import { MORE_ID, MORE_MODES, isMoreMode, tileValueFor } from './moreModes.mjs';
import { LAYOUT_MODES, MODE_IDS, RETIRED_MODES } from '../../data/layout-modes.js';
import { STUB_VOICES } from '../../data/voices.js';
import { useStore } from '../../state/store.js';
import * as REG from '../../agentUi/uiRegistry.mjs';

let n = 0;
const ok = (name) => console.log(`  ok ${++n} — ${name}`);

// 1 — the tiles and MORE ▸ together cover every layout mode exactly once
{
  const tiles = STUB_VOICES.map((v) => v.id);
  const more = MORE_MODES.map((m) => m.id);
  assert.equal(
    tiles.length + more.length,
    LAYOUT_MODES.length - RETIRED_MODES.length,
    'tiles + more = every mode on offer',
  );
  assert.deepEqual(RETIRED_MODES, ['eden'], '#3022: only BLOOM is retired, and it still plays');
  assert.deepEqual([...tiles, ...more, ...RETIRED_MODES].sort(), [...MODE_IDS].sort(), 'no mode missing, none twice');
  assert.ok(more.includes('phyllotaxis'), 'phyllotaxis (DIVERGENCE’s mode) is reachable behind MORE ▸');
  assert.ok(!MODE_IDS.includes(MORE_ID), 'the MORE cell id is never a mode id');
  assert.equal(tiles.length + 1, 16, 'MORE ▸ fills the 16th slot of the 4-column matrix');
  ok('the 15 tiles and MORE ▸ cover every layout mode on offer exactly once');
}

// 2 — which cell a stored mode lights
{
  assert.equal(tileValueFor('grid'), 'grid', 'a tile mode lights its tile');
  assert.equal(tileValueFor('poisson'), MORE_ID, 'a hidden mode lights MORE ▸');
  assert.equal(tileValueFor('nope'), null, 'an unknown mode lights nothing');
  assert.equal(tileValueFor(null), null);
  assert.equal(isMoreMode('phyllotaxis'), true);
  assert.equal(isMoreMode('grid'), false);
  ok('a stored mode lights its tile, MORE ▸ for a hidden mode, nothing for an unknown one');
}

// 3 — a hidden mode rides the same MIX road as a tile; an unknown id is still refused
{
  const S = () => useStore.getState();
  useStore.setState({ layoutParams: { ...S().layoutParams, mode: 'grid' }, lockedParams: {} });
  const before = S().layoutParams;
  S().loadStubMode('not-a-mode');
  assert.equal(S().layoutParams, before, 'an unknown id changes nothing');
  S().loadStubMode('poisson');
  const mix = S().voiceMix || S().paramsMix || null;
  const target = mix && mix.to && mix.to.params ? mix.to.params.mode : S().layoutParams.mode;
  assert.equal(target, 'poisson', 'a hidden mode opens the same mix toward it');
  useStore.setState({
    lockedParams: { mode: true },
    layoutParams: { ...S().layoutParams, mode: 'grid' },
    voiceMix: null,
  });
  S().loadStubMode('phyllotaxis');
  assert.equal(S().layoutParams.mode, 'grid', 'a locked mode holds');
  ok('a hidden mode loads on the MIX road; unknown ids are refused; a lock holds');
}

// 4 — the agent UI registry lists the same modes behind MORE ▸
{
  const ctl = Object.values(REG)
    .filter(Array.isArray)
    .flat()
    .find((c) => c && c.id === 'build.layout-more');
  assert.ok(ctl, 'the registry carries build.layout-more');
  assert.deepEqual(
    [...ctl.options],
    MORE_MODES.map((m) => m.id),
    'its options are exactly the modes behind MORE ▸',
  );
  ok('the registry lists exactly the modes behind MORE ▸');
}

console.log(`moreModes.selfcheck: OK (${n} checks)`);
