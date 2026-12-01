// stageCreatureFigures.selfcheck.mjs — #2612: a stage-dealt creature reaches the scene contract as a FIGURE.
// Audit: docs/design/stage-reachability-audit-2026-11-30.md §1 R1. The rig expansion (gl/sceneContract.js) runs on the
// records in `doc.customAssets`; a stage-dealt creature lives in `state.stageBirths`, so the contract must be handed the
// same stage pool the resolver placed from (`poolWithBirths` + banked constructs), not the overlay alone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSceneContract } from './sceneContract.js';
import { useStore } from '../state/store.js';
import { poolWithBirths } from '../engine/kineticBirths.mjs';

const here = dirname(fileURLToPath(import.meta.url));
let n = 0;
const ok = (name) => console.log(`  ok ${++n} — ${name}`);

// A real stage deal: one CHAOS roll on a fresh store.
useStore.setState({ seed: 0x2612, stageBirths: [], stageDealPress: 0 });
useStore.getState().kineticRoll();
const s = useStore.getState();
const births = s.stageBirths || [];
assert.ok(births.length > 0, 'the CHAOS roll deals creatures');
const tile = births[0].tile;
assert.ok(tile && tile.rig, 'a dealt creature tile carries its rig');

const pal = { colors: ['#111111', '#eeeeee', '#ee3333'], bg: '#111111' };
const item = {
  x: 500,
  y: 350,
  scale: 1.4,
  scaleY: 1.4,
  rotation: 0,
  alpha: 1,
  assetId: tile.id,
  color: '#eeeeee',
  accent: '#ee3333',
  key: `p0-${tile.id}`,
};
const layers = [
  {
    id: 'bg',
    layer: { id: 'bg', name: 'BG' },
    layoutParams: { blendMode: 'normal' },
    palette: pal,
    items: [item],
    layerOpacity: 1,
    layerBlendMode: 'normal',
  },
];
const doc = (customAssets) => ({
  seed: s.seed,
  quality: 'balanced',
  layers: [{ id: 'bg', type: 'content', visible: true }],
  customAssets,
});
const parts = (c) => c.instances.filter((i) => String(i.key || '').startsWith(`p0-${tile.id}#`)).length;

// 1 — with the overlay alone (the pre-#2612 wiring) the rig is never found: the creature is one flat tile.
{
  const c = buildSceneContract({ doc: doc(s.customAssets || []), resolvedLayers: layers });
  assert.equal(parts(c), 0, 'overlay alone: no figure parts');
  ok('the overlay alone never expands a stage birth (the bug, pinned)');
}

// 2 — with the stage pool the creature expands into its figure.
{
  const c = buildSceneContract({ doc: doc(poolWithBirths(s.customAssets || [], births)), resolvedLayers: layers });
  assert.ok(parts(c) > 0, `stage pool: the figure expands (parts ${parts(c)})`);
  ok('the stage pool expands a stage-dealt creature into its figure parts');
}

// 3 — the live loop hands the contract the stage pool (the one-writer seam).
{
  const src = readFileSync(join(here, 'liveLoop.mjs'), 'utf8');
  const at = src.indexOf('const contract = buildSceneContract(');
  assert.ok(at > 0, 'the live loop builds the contract');
  const call = src.slice(at, src.indexOf('accum: null', at));
  assert.match(call, /customAssets: stagePool\(s\)/, 'the contract doc carries stagePool(s)');
  assert.doesNotMatch(call, /customAssets: s\.customAssets/, 'never the overlay alone');
  ok('the live loop hands the contract the same pool the resolver placed from');
}

console.log(`stageCreatureFigures.selfcheck: OK (${n} checks)`);
