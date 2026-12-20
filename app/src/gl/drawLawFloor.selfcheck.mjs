// drawLawFloor.selfcheck.mjs — WEAVE DO3 (#2897, spec D6 / W4): the shared FLOOR.
//
// Under drawLaw 1 the figure ground (creatureRig placeGround) and the beast's foot trace (expandBeast traceMarks) are
// tagged band 'floor' where they are made, and the scene contract moves each layer's FLOOR items under every mark of
// that layer, keeping their relative order. Today (law 0) the ground and the trace paint at their owner's slot, over
// every earlier mark (D6). The contract's law is the doc's (a played take's — playback.mjs lays it over the view and
// the loop puts it on the doc), else the live law. Law 0 is byte-identical: no tag, no move.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildSceneContract, serializeSceneContract, floorFirst, contractDrawLaw } from './sceneContract.js';
import { sourceRecord } from '../engine/creatureBreed.js';
import { creatureTile } from '../engine/creatureAssembler.js';
import { dealBeastMeasures, beastTile } from '../engine/beastTile.js';
import { sanitizeOverlay } from '../assets/overlay.js';
import { ASSETS } from '../data/assets/index.js';
import { COMPOSITION_PRESETS } from '../data/presets.js';
import { VOICE_DECK } from '../data/voiceDeck.js';
import { LIVE_DRAW_LAW } from '../engine/drawBands.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const POINTS = [
  { x: 50, y: 5, role: 'H' },
  { x: 10, y: 60, role: 'L' },
  { x: 90, y: 60, role: 'L' },
];
const founder = (() => {
  const rec = sourceRecord(
    {
      kind: 'assembly',
      assetId: 'org_blob_01',
      points: POINTS,
      lookId: COMPOSITION_PRESETS[0].id,
      voiceId: VOICE_DECK[0].id,
    },
    11,
  );
  assert.ok(rec, 'fixture: a founder');
  return sanitizeOverlay([
    creatureTile(
      rec,
      ASSETS.find((a) => a.id === rec.body),
    ),
  ])[0];
})();
const beast = sanitizeOverlay([beastTile(dealBeastMeasures(7, 0))])[0];
const mark = (assetId, key, x, y) => ({
  assetId,
  x,
  y,
  scale: 2,
  rotation: 0,
  key,
  color: '#1b1b1b',
  accent: '#e8553a',
  alpha: 100,
  seedOffset: 3,
});
const PAL = { bg: '#efe9dd', swatches: ['#1b1b1b', '#e8553a', '#2a6f97', '#d9a441'] }; // a stage palette: the figure ground paints its bg
// marks first, then the figure (its ground paints at the figure's slot today), then a beast (its trace likewise),
// then a mark after them; a second layer with a figure of its own
const stage = (doc = {}) =>
  buildSceneContract({
    doc: {
      seed: 7,
      customAssets: [founder, beast],
      kinemeTime: 30, // a few crank turns: the trace sets down one mark per completed turn
      ...doc,
    },
    resolvedLayers: [
      {
        id: 'L',
        isFx: false,
        palette: PAL,
        items: [
          mark('geo_tri_01', 'a', 200, 200),
          mark('geo_chev_01', 'b', 260, 220),
          mark(founder.id, 'C', 300, 300),
          mark(beast.id, 'B', 600, 320),
          mark('geo_tri_02', 'z', 400, 420),
        ],
      },
      {
        id: 'M',
        isFx: false,
        palette: PAL,
        items: [mark('geo_tri_01', 'm', 500, 150), mark(founder.id, 'D', 700, 200)],
      },
    ],
  });
const isFloorKey = (k) => /#ground$|#trace\d+$/.test(k);
const layerOf = (c, id) => c.instances.filter((i) => i.layer === id);

const law0 = stage({ drawLaw: 0 });
const law1 = stage({ drawLaw: 1 });

ok('fixtures: a figure ground and a beast trace are on the stage', () => {
  assert.ok(
    law0.instances.some((i) => /#ground$/.test(i.key)),
    'a ground',
  );
  assert.ok(
    law0.instances.some((i) => /#trace\d+$/.test(i.key)),
    'a trace',
  );
});
ok('law 0: no tag and no move — the ground and the trace paint at their owner’s slot, over earlier marks (D6)', () => {
  assert.ok(!law0.instances.some((i) => 'band' in i), 'no band field anywhere');
  const L = layerOf(law0, 'L').map((i) => i.key);
  assert.ok(L.indexOf('a') < L.indexOf('C#ground'), 'today the ground paints over mark a');
});
ok('law 1: the ground and the trace carry band floor and sit under every mark of their layer, in their order', () => {
  for (const id of ['L', 'M']) {
    const keys = layerOf(law1, id).map((i) => i.key);
    const floor = keys.filter(isFloorKey);
    assert.ok(floor.length > 0, `${id}: floor items`);
    assert.deepEqual(keys.slice(0, floor.length), floor, `${id}: the floor first`);
    const before = layerOf(law0, id).map((i) => i.key);
    assert.deepEqual(floor, before.filter(isFloorKey), `${id}: the floor keeps its relative order`);
    assert.deepEqual(
      keys.filter((k) => !isFloorKey(k)),
      before.filter((k) => !isFloorKey(k)),
      `${id}: the rest too`,
    );
  }
  for (const i of law1.instances) assert.equal(i.band === 'floor', isFloorKey(i.key), `${i.key}: tagged iff floor`);
});
ok('law 1 only reorders and tags: the same items otherwise, layer for layer', () => {
  const strip = (c) =>
    c.instances
      .map(({ band, ...rest }) => (void band, JSON.stringify(rest)))
      .sort()
      .join('\n');
  assert.equal(strip(law1), strip(law0));
  assert.deepEqual(
    [...new Set(law1.instances.map((i) => i.layer))],
    [...new Set(law0.instances.map((i) => i.layer))],
    'layers keep their order',
  );
});
ok('the contract’s law: the doc’s when known, else the live law; absent paints like the live stage', () => {
  assert.equal(LIVE_DRAW_LAW, 1);
  assert.equal(contractDrawLaw({}), LIVE_DRAW_LAW);
  assert.equal(contractDrawLaw({ drawLaw: 0 }), 0);
  assert.equal(contractDrawLaw({ drawLaw: 1 }), 1);
  for (const junk of [2, '1', null, 1.5]) assert.equal(contractDrawLaw({ drawLaw: junk }), LIVE_DRAW_LAW);
  assert.equal(serializeSceneContract(stage()), serializeSceneContract(law1), 'absent = law 1');
});
ok('floorFirst: per layer, stable; a list with no floor item (or law 0) is the very array', () => {
  const xs = [
    { layer: 'A', key: 'a1' },
    { layer: 'A', key: 'g1', band: 'floor' },
    { layer: 'A', key: 'a2' },
    { layer: 'B', key: 'b1' },
    { layer: 'B', key: 'g2', band: 'floor' },
    { layer: 'B', key: 'g3', band: 'floor' },
  ];
  assert.deepEqual(
    floorFirst(xs, 1).map((x) => x.key),
    ['g1', 'a1', 'a2', 'g2', 'g3', 'b1'],
  );
  assert.equal(floorFirst(xs, 0), xs);
  const none = xs.filter((x) => !x.band);
  assert.equal(floorFirst(none, 1), none);
});
ok(
  'a played take paints its own law: playback lays drawLaw over the view, the loop puts it on the contract doc',
  () => {
    const pb = readFileSync(new URL('./playback.mjs', import.meta.url), 'utf8');
    assert.ok(pb.includes('out.drawLaw = active.drawLaw;'));
    const loop = readFileSync(new URL('./liveLoop.mjs', import.meta.url), 'utf8');
    const at = loop.indexOf('const contract = buildSceneContract({');
    assert.ok(
      loop.slice(at, at + 1200).includes('drawLaw: s.drawLaw,'),
      'the contract doc carries the view’s draw law',
    );
  },
);

console.log(`drawLawFloor.selfcheck: ok (${n} checks)`);
