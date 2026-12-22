// node docs/captures-2927-tile-reroll/capture.mjs  (from app/) — one double-click on a layout tile, as it plays.
// The real resolver (motion law v1, seed 2927, MIX 2 s) drawn by the app's own GL renderer (software GL).
// sheet.png: PHYLLO, RAIL, STREAM and FROND. Left is before the double-click, then 0.5 s, 1 s, 1.5 s and 2.1 s after it.
import { writeFileSync } from "node:fs";
import { createLiveResolver } from "../../app/src/gl/liveResolve.mjs";
import { buildSceneContract } from "../../app/src/gl/sceneContract.js";
import {
  DEFAULT_LAYOUT_PARAMS,
  normalizeLayoutParams,
} from "../../app/src/data/layout-modes.js";
import { rollTile } from "../../app/src/state/tileRoll.mjs";
import { mkRng } from "../../app/src/engine/prng.js";
import {
  renderAccumViaGL,
  closeGlDriver,
} from "../../app/src/gl/parity/glDriver.mjs";
import { encodePng } from "../../tools/gl-inspector/rig/lib/rig.mjs";

const SEED = 2927;
const W = 384;
const H = 269;
const GAP = 6;
const MODES = ["phyllotaxis", "rails", "streamline", "lsystem"];
const AFTER = [0, 0.5, 1, 1.5, 2.1]; // seconds after the double-click; 0 is the last frame before it
const docFor = (seed) => ({
  seed,
  layers: [{ id: "lyr-a", type: "content" }],
  paletteId: "hydra",
});

/** The scenes at each time in AFTER: 30 frames before the roll, then the roll, then the glide. */
function play(mode) {
  const r = createLiveResolver({ motionLaw: 1 });
  const from = normalizeLayoutParams({
    ...DEFAULT_LAYOUT_PARAMS,
    mode,
    layoutLaw: 1,
    density: 100,
    scale: { x: [0.2, 0.3], y: [0.2, 0.3] },
  });
  const to = normalizeLayoutParams(rollTile(mode, from, {}, mkRng(SEED)));
  const at = AFTER.map((s) => 30 + Math.round(s * 60));
  const scenes = [];
  for (let f = 0; f <= at.at(-1); f++) {
    const seed = f <= 30 ? SEED : SEED + 1;
    const layers = r.resolveLayers({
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
      layoutParams: f <= 30 ? from : to,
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
      mixSeconds: 2,
      beatMs: 500,
    });
    if (at.includes(f))
      scenes.push(
        buildSceneContract({
          doc: docFor(seed),
          resolvedLayers: JSON.parse(JSON.stringify(layers)),
          caps: null,
          accum: null,
        }),
      );
  }
  r.dispose();
  return scenes;
}

const sheetW = AFTER.length * W + (AFTER.length - 1) * GAP;
const sheetH = MODES.length * H + (MODES.length - 1) * GAP;
const sheet = new Uint8Array(sheetW * sheetH * 4).fill(255);
for (const [row, mode] of MODES.entries())
  for (const [col, scene] of play(mode).entries()) {
    const img = await renderAccumViaGL([scene], {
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
