// node ../docs/captures-2951-grazers/capture.mjs  (from app/): GRAZERS on BG WHITE, 24 accumulated frames.
// Left: the palette stamp (before #2951). Right: stamped in the background shown, as the live loop does now.
import { writeFileSync } from "node:fs";
import { createLiveResolver } from "../../app/src/gl/liveResolve.mjs";
import { grazersOnGround } from "../../app/src/gl/grazerGround.mjs";
import { buildSceneContract } from "../../app/src/gl/sceneContract.js";
import {
  DEFAULT_LAYOUT_PARAMS,
  normalizeLayoutParams,
} from "../../app/src/data/layout-modes.js";
import { getPreset } from "../../app/src/data/presets.js";
import {
  renderAccumViaGL,
  closeGlDriver,
} from "../../app/src/gl/parity/glDriver.mjs";
import { encodePng } from "../../tools/gl-inspector/rig/lib/rig.mjs";

const SEED = 2951;
const W = 640;
const H = 448;
const GAP = 6;
const POOL = ["geo_circle_01", "geo_hex_01", "org_petal_02", "rad_petals_01"];
const { scale, ...look } = getPreset("bio-graze").params;

function frames(ground) {
  const r = createLiveResolver({ motionLaw: 1 });
  const out = [];
  for (let f = 0; f < 96; f++) {
    const layers = r.resolveLayers({
      layers: [
        {
          id: "a",
          name: "A",
          visible: true,
          layerBlendMode: "normal",
          layerOpacity: 1,
        },
      ],
      activeLayerId: "a",
      layerSnapshots: {},
      seed: SEED,
      paletteId: "neon-brood",
      paletteOverrides: null,
      userPalettes: [],
      layoutParams: normalizeLayoutParams({
        ...DEFAULT_LAYOUT_PARAMS,
        ...look,
        scale: { x: scale, y: scale },
      }),
      caGrid: null,
      enabledAssets: Object.fromEntries(POOL.map((id) => [id, true])),
      assetWeightOverrides: {},
      customAssets: [],
      quality: "balanced",
      lockedParams: {},
      loopTimeMs: f * 33,
      dtSec: 1 / 30,
      scaleMul: 1,
      alphaBoost: 0,
      effectiveScale: scale,
      effectiveAlpha: [50, 100],
      phraseWrapGen: 0,
      attractor: null,
      mixSeconds: 0,
      beatMs: 500,
    });
    if (f % 4 !== 3) continue;
    const doc = {
      seed: SEED,
      layers: [{ id: "a", type: "content" }],
      paletteId: "neon-brood",
    };
    out.push(
      buildSceneContract({
        doc,
        resolvedLayers: JSON.parse(
          JSON.stringify(grazersOnGround(layers, ground)),
        ),
        caps: null,
        accum: null,
      }),
    );
  }
  r.dispose();
  return out;
}

const sheetW = 2 * W + GAP;
const sheet = new Uint8Array(sheetW * H * 4).fill(128);
for (const [col, ground] of [null, "#ffffff"].entries()) {
  const img = await renderAccumViaGL(frames(ground), {
    width: W,
    height: H,
    bg: "#ffffff",
    fade: 0.92,
  });
  for (let y = 0; y < H; y++)
    sheet.set(
      img.pixels.subarray(y * W * 4, (y + 1) * W * 4),
      (y * sheetW + col * (W + GAP)) * 4,
    );
}
await closeGlDriver();
writeFileSync(
  new URL("./before-after.png", import.meta.url),
  encodePng(sheetW, H, sheet, 4),
);
