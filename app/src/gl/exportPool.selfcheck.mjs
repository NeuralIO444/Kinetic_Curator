// exportPool.selfcheck.mjs — #2616: stills / exports place from the pool the live stage places from (the catalogue,
// the overlay, stage births and banked construct tiles). Audit
// docs/design/stage-reachability-audit-2026-11-30.md §1 R5.
import assert from 'node:assert/strict';
import { exportPool, resolveLayers } from '../../../studio/render.mjs';
import { ASSETS } from '../data/assets/index.js';
import { getRenderCaps } from '../data/quality.js';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { useStore } from '../state/store.js';
import { assembleConstruct, constructTileId } from '../engine/constructAssembler.js';
import { constructRule, CONSTRUCT_STYLE_IDS } from '../engine/constructRules.js';

let n = 0;
const ok = (name) => console.log(`  ok ${++n} — ${name}`);
const caps = getRenderCaps('balanced', false);
const doc = (over) => ({
  version: 1,
  seed: 2616,
  paletteId: 'praystation',
  layoutParams: { ...DEFAULT_LAYOUT_PARAMS, lifeDrift: 0, count: 60, mode: 'grid' },
  quality: 'balanced',
  ...over,
});
const placed = (d) => new Set(resolveLayers(d, { caps })[0].items.map((i) => i.assetId));

// 1 — a document with no overlay, births or constructs: the catalogue, exactly
{
  assert.equal(exportPool(doc({})), ASSETS, 'the same catalogue list');
  ok('no overlay, births or constructs: the export pool is the catalogue');
}

// 2 — a stage birth and a banked construct, enabled alone, are placed in the export
{
  useStore.setState({ seed: 0x2616, stageBirths: [], stageDealPress: 0 });
  useStore.getState().kineticRoll();
  const birth = useStore.getState().stageBirths[0];
  const byId = new Map(ASSETS.map((a) => [a.id, a]));
  const rule = constructRule(CONSTRUCT_STYLE_IDS[0], (id) => byId.get(id) || null, null);
  const rec = assembleConstruct({ ...rule, vocabulary: rule.vocabulary.slice(0, 2), seed: 0x2616 });
  const cTile = constructTileId(rec.id);
  const d = doc({
    stageBirths: [birth],
    constructRecords: [rec],
    enabledAssets: { [birth.tile.id]: true, [cTile]: true },
  });
  const ids = exportPool(d).map((a) => a.id);
  assert.ok(ids.includes(birth.tile.id) && ids.includes(cTile), 'both tiles join the export pool');
  const got = placed(d);
  assert.ok(got.has(birth.tile.id), 'the stage-born creature is placed in the still');
  assert.ok(got.has(cTile), 'the banked construct is placed in the still');
  ok('a stage birth and a banked construct are placed in a still');
}

console.log(`exportPool.selfcheck: OK (${n} checks)`);
