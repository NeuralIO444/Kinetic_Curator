// node docs/captures-2926-fill-stage/capture.mjs  (from app/) — PHI, PHYLLO and FROND before and after #2926.
// The real resolver (motion law v1, seed 2926, full density) drawn by the app's own GL renderer
// (software GL). sheet.png, top to bottom: PHI, PHYLLO, FROND, then the same three at COUNT 700. Left is law 0; then law 1 at three seeds.
import { writeFileSync } from "node:fs";
import { createLiveResolver } from "../../app/src/gl/liveResolve.mjs";
import { buildSceneContract } from "../../app/src/gl/sceneContract.js";
import {
  DEFAULT_LAYOUT_PARAMS,
  normalizeLayoutParams,
} from "../../app/src/data/layout-modes.js";
import {
  renderAccumViaGL,
  closeGlDriver,
} from "../../app/src/gl/parity/glDriver.mjs";
import { encodePng } from "../../tools/gl-inspector/rig/lib/rig.mjs";

const SEED = 2926;
const W = 480;
const H = 336;
const GAP = 6;
const MODES = [
  ["fibonacci", 240],
  ["phyllotaxis", 240],
  ["lsystem", 240],
  ["fibonacci", 700],
  ["phyllotaxis", 700],
  ["lsystem", 700],
];
const SHOTS = [
  [0, SEED],
  [1, SEED],
  [1, SEED + 1],
  [1, SEED + 2],
];
const docFor = (seed) => ({
  seed,
  layers: [{ id: "lyr-a", type: "content" }],
  paletteId: "hydra",
});

function frameAt(mode, layoutLaw, seed, count) {
  const r = createLiveResolver({ motionLaw: 1 });
  const layoutParams = normalizeLayoutParams({
    ...DEFAULT_LAYOUT_PARAMS,
    mode,
    layoutLaw,
    count,
    density: 100,
    scale: { x: [0.2, 0.3], y: [0.2, 0.3] },
  });
  let layers;
  for (let f = 0; f <= 30; f++)
    layers = r.resolveLayers({
      layers: [
        {
          id: "lyr-a",
          name: "A",
          visible: true,
          layerBlendMode: "normal",
          layerOpacity: 1,
        },
      ],
      activeLayerId: "lyr-a",
      layerSnapshots: {},
      seed,
      paletteId: "hydra",
      paletteOverrides: null,
      userPalettes: [],
      layoutParams,
      caGrid: null,
      enabledAssets: { geo_circle_01: true, org_blob_04: true },
      assetWeightOverrides: {},
      customAssets: [],
      quality: "balanced",
      lockedParams: {},
      loopTimeMs: f * (1000 / 60),
      dtSec: 1 / 60,
      scaleMul: 1,
      alphaBoost: 0,
      effectiveScale: [0.2, 0.3],
      effectiveAlpha: [80, 100],
      phraseWrapGen: 0,
      attractor: null,
      mixSeconds: 0,
      beatMs: 500,
    });
  const scene = buildSceneContract({
    doc: docFor(seed),
    resolvedLayers: JSON.parse(JSON.stringify(layers)),
    caps: null,
    accum: null,
  });
  r.dispose();
  return scene;
}

const sheetW = SHOTS.length * W + (SHOTS.length - 1) * GAP;
const sheetH = MODES.length * H + (MODES.length - 1) * GAP;
const sheet = new Uint8Array(sheetW * sheetH * 4).fill(255);
for (const [row, [mode, count]] of MODES.entries())
  for (const [col, [law, seed]] of SHOTS.entries()) {
    const img = await renderAccumViaGL([frameAt(mode, law, seed, count)], {
      width: W,
      height: H,
      bg: "#101010",
      fade: 0,
    });
    for (let y = 0; y < H; y++)
      sheet.set(
        img.pixels.subarray(y * W * 4, (y + 1) * W * 4),
        ((row * (H + GAP) + y) * sheetW + col * (W + GAP)) * 4,
      );
  }
await closeGlDriver();
writeFileSync(
  new URL("./sheet.png", import.meta.url),
  encodePng(sheetW, sheetH, sheet, 4),
);
console.log(`sheet.png ${sheetW} x ${sheetH}`);
