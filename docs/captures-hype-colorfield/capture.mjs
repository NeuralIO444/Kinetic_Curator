// node docs/captures-hype-colorfield/capture.mjs  (from app/): the `colorfield` palette shift against BAND.
// The real resolver, seed 2100, drawn by the app's own GL renderer (software GL). sheet.png: BAND on top, COLORFIELD
// below; left to right POIS + hydra, GRID + transit, FLOW + neon-brood. Same marks in the same places, only colour moves.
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
  ['poisson', 'hydra'],
  ['grid', 'transit'],
  ['flow', 'neon-brood'],
];
const SHIFTS = ['band', 'colorfield'];

function frame(mode, paletteId, paletteShift) {
  const r = createLiveResolver({ motionLaw: 1 });
  const layoutParams = normalizeLayoutParams({
    ...DEFAULT_LAYOUT_PARAMS,
    mode,
    paletteShift,
    count: 420,
    density: 100,
    scale: { x: [0.3, 0.6], y: [0.3, 0.6] },
  });
  const layers = r.resolveLayers({
    layers: [{ id: 'lyr-a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 }],
    activeLayerId: 'lyr-a',
    layerSnapshots: {},
    seed: SEED,
    paletteId,
    paletteOverrides: null,
    userPalettes: [],
    layoutParams,
    caGrid: null,
    enabledAssets: { geo_circle_01: true, org_blob_04: true },
    assetWeightOverrides: {},
    customAssets: [],
    quality: 'balanced',
    lockedParams: {},
    loopTimeMs: 0,
    dtSec: 1 / 60,
    scaleMul: 1,
    alphaBoost: 0,
    effectiveScale: [0.3, 0.6],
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
const sheetH = SHIFTS.length * H + (SHIFTS.length - 1) * GAP;
const sheet = new Uint8Array(sheetW * sheetH * 4).fill(255);
for (const [row, shift] of SHIFTS.entries())
  for (const [col, [mode, pal]] of SCENES.entries()) {
    const img = await renderAccumViaGL([frame(mode, pal, shift)], { width: W, height: H, bg: '#101010', fade: 0 });
    for (let y = 0; y < H; y++)
      sheet.set(
        img.pixels.subarray(y * W * 4, (y + 1) * W * 4),
        ((row * (H + GAP) + y) * sheetW + col * (W + GAP)) * 4,
      );
  }
await closeGlDriver();
writeFileSync(new URL('./sheet.png', import.meta.url), encodePng(sheetW, sheetH, sheet, 4));
console.log(`sheet.png ${sheetW} x ${sheetH}`);
