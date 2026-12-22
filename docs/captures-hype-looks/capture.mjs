// node docs/captures-hype-looks/capture.mjs  (from app/): the six HYPE Looks, from their shipped recipes.
// Each Look wears its own paired palette and a pool dealt the way the KINETIC look pass deals it. sheet-1.png: LODESTONE,
// WINDROW, COMPASS BLOOM; sheet-2.png: PIGMENT POOLS, DYE MAP, SPRING TIDE. The two rows are two seeds.
import { writeFileSync } from 'node:fs';
import { createLiveResolver } from '../../app/src/gl/liveResolve.mjs';
import { buildSceneContract } from '../../app/src/gl/sceneContract.js';
import { DEFAULT_LAYOUT_PARAMS, normalizeLayoutParams } from '../../app/src/data/layout-modes.js';
import { renderAccumViaGL, closeGlDriver } from '../../app/src/gl/parity/glDriver.mjs';
import { encodePng } from '../../tools/gl-inspector/rig/lib/rig.mjs';
import { COMPOSITION_PRESETS } from '../../app/src/data/presets.js';
import { ASSETS } from '../../app/src/data/assets/index.js';
import { dealPoolFor, dealableRecords, kitDescriptors } from '../../app/src/state/rollPool.mjs';
import { mkRng } from '../../app/src/engine/prng.js';

const W = 640;
const H = 448;
const GAP = 6;
const SEEDS = [2100, 77];
const SHEETS = [
  ['lodestone', 'windrow', 'compass-bloom'],
  ['pigment-pools', 'dye-map', 'spring-tide'],
];
const RECORDS = dealableRecords(ASSETS, []);
const kitContext = () => ({
  artistKits: [],
  descriptors: kitDescriptors(RECORDS, { assets: ASSETS, customAssets: [] }),
});

function frame(id, seed) {
  const look = COMPOSITION_PRESETS.find((p) => p.id === id);
  const paletteId = look.paletteId;
  const pool = dealPoolFor(RECORDS, mkRng(seed), { ...look, kitContext }).ids;
  const r = createLiveResolver({ motionLaw: 1 });
  const layoutParams = normalizeLayoutParams({ ...DEFAULT_LAYOUT_PARAMS, ...look.params, composition: id });
  const layers = r.resolveLayers({
    layers: [
      {
        id: 'lyr-a',
        name: 'A',
        visible: true,
        layerBlendMode: 'normal',
        layerOpacity: 1,
      },
    ],
    activeLayerId: 'lyr-a',
    layerSnapshots: {},
    seed,
    paletteId,
    paletteOverrides: null,
    userPalettes: [],
    layoutParams,
    caGrid: null,
    enabledAssets: Object.fromEntries(pool.map((a) => [a, true])),
    assetWeightOverrides: {},
    customAssets: [],
    quality: 'balanced',
    lockedParams: {},
    loopTimeMs: 0,
    dtSec: 1 / 60,
    scaleMul: 1,
    alphaBoost: 0,
    effectiveScale: look.params.scale,
    effectiveAlpha: look.params.alpha,
    phraseWrapGen: 0,
    attractor: null,
    mixSeconds: 0,
    beatMs: 500,
  });
  const scene = buildSceneContract({
    doc: { seed, layers: [{ id: 'lyr-a', type: 'content' }], paletteId },
    resolvedLayers: JSON.parse(JSON.stringify(layers)),
    caps: null,
    accum: null,
  });
  r.dispose();
  return scene;
}

const sheetW = 3 * W + 2 * GAP;
const sheetH = SEEDS.length * H + GAP;
for (const [n, looks] of SHEETS.entries()) {
  const sheet = new Uint8Array(sheetW * sheetH * 4).fill(255);
  for (const [row, seed] of SEEDS.entries())
    for (const [col, id] of looks.entries()) {
      const img = await renderAccumViaGL([frame(id, seed)], { width: W, height: H, bg: '#101010', fade: 0 });
      for (let y = 0; y < H; y++)
        sheet.set(
          img.pixels.subarray(y * W * 4, (y + 1) * W * 4),
          ((row * (H + GAP) + y) * sheetW + col * (W + GAP)) * 4,
        );
    }
  writeFileSync(new URL(`./sheet-${n + 1}.png`, import.meta.url), encodePng(sheetW, sheetH, sheet, 4));
}
await closeGlDriver();
console.log('sheet-1.png, sheet-2.png');
