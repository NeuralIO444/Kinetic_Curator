// node docs/captures-2981-heroes/capture.mjs <out.png>  (from app/): HEROES on HIGH over marks that all point up.
// Run on main for before.png and on the fix for after.png. Left to right GRID, POIS, PHYLLO; the real resolver and renderer.
import { writeFileSync } from 'node:fs';
import { createLiveResolver } from '../../app/src/gl/liveResolve.mjs';
import { buildSceneContract } from '../../app/src/gl/sceneContract.js';
import { DEFAULT_LAYOUT_PARAMS, normalizeLayoutParams } from '../../app/src/data/layout-modes.js';
import { renderAccumViaGL, closeGlDriver } from '../../app/src/gl/parity/glDriver.mjs';
import { encodePng } from '../../tools/gl-inspector/rig/lib/rig.mjs';

const SEED = 2100;
const W = 640;
const H = 448;
const GAP = 6;
const SCENES = [
  ['grid', 'hydra'],
  ['poisson', 'transit'],
  ['phyllotaxis', 'neon-brood'],
];
const ROWS = [7];

function frame(mode, paletteId, heroes) {
  const r = createLiveResolver({ motionLaw: 1 });
  const layoutParams = normalizeLayoutParams({
    ...DEFAULT_LAYOUT_PARAMS,
    mode,
    heroes,
    rotate: [0, 0],
    count: 220,
    density: 100,
    scale: { x: [0.25, 0.35], y: [0.25, 0.35] },
  });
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
    seed: SEED,
    paletteId,
    paletteOverrides: null,
    userPalettes: [],
    layoutParams,
    caGrid: null,
    enabledAssets: { geo_tri_01: true },
    assetWeightOverrides: {},
    customAssets: [],
    quality: 'balanced',
    lockedParams: {},
    loopTimeMs: 0,
    dtSec: 1 / 60,
    scaleMul: 1,
    alphaBoost: 0,
    effectiveScale: [0.25, 0.35],
    effectiveAlpha: [90, 100],
    phraseWrapGen: 0,
    attractor: null,
    mixSeconds: 0,
    beatMs: 500,
  });
  const scene = buildSceneContract({
    doc: { seed: SEED, layers: [{ id: 'lyr-a', type: 'content' }], paletteId },
    resolvedLayers: JSON.parse(JSON.stringify(layers)),
    caps: null,
    accum: null,
  });
  r.dispose();
  return scene;
}

const sheetW = SCENES.length * W + (SCENES.length - 1) * GAP;
const sheetH = ROWS.length * H + (ROWS.length - 1) * GAP;
const sheet = new Uint8Array(sheetW * sheetH * 4).fill(255);
for (const [row, heroes] of ROWS.entries())
  for (const [col, [mode, pal]] of SCENES.entries()) {
    const img = await renderAccumViaGL([frame(mode, pal, heroes)], {
      width: W,
      height: H,
      bg: '#101010',
      fade: 0,
    });
    for (let y = 0; y < H; y++)
      sheet.set(
        img.pixels.subarray(y * W * 4, (y + 1) * W * 4),
        ((row * (H + GAP) + y) * sheetW + col * (W + GAP)) * 4,
      );
  }
await closeGlDriver();
writeFileSync(process.argv[2], encodePng(sheetW, sheetH, sheet, 4));
console.log(`${process.argv[2]} ${sheetW} x ${sheetH}`);
