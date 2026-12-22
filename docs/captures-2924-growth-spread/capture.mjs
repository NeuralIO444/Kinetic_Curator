// node docs/captures-2924-growth-spread/capture.mjs  (from app/) — CORAL, BLOOM and BRANCH before and after #2924.
// The real resolver (motion law v1, seed 2924, the default count, density and scale) drawn by the app's own GL renderer
// (software GL). sheet.png, left to right: law 0 at frame 300, then law 1 at frames 10, 50 and 300.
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

const SEED = 2924;
const W = 560;
const H = 392;
const GAP = 6;
const MODES = ["dla", "eden", "colonize"];
const SHOTS = [
  [0, 300],
  [1, 10],
  [1, 50],
  [1, 300],
];
const doc = {
  seed: SEED,
  layers: [{ id: "lyr-a", type: "content" }],
  paletteId: "hydra",
};

function frameAt(mode, layoutLaw, last) {
  const r = createLiveResolver({ motionLaw: 1 });
  const layoutParams = normalizeLayoutParams({
    ...DEFAULT_LAYOUT_PARAMS,
    mode,
    layoutLaw,
    scale: { x: [0.2, 0.42], y: [0.2, 0.42] },
  });
  let layers;
  for (let f = 0; f <= last; f++)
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
      seed: SEED,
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
      effectiveScale: [0.2, 0.42],
      effectiveAlpha: [80, 100],
      phraseWrapGen: 0,
      attractor: null,
      mixSeconds: 0,
      beatMs: 500,
    });
  const scene = buildSceneContract({
    doc,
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
for (const [row, mode] of MODES.entries())
  for (const [col, [law, last]] of SHOTS.entries()) {
    const img = await renderAccumViaGL([frameAt(mode, law, last)], {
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
