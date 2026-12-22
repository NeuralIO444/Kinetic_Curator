// node ../docs/review/2931/capture.mjs <frames dir> [part/of] [fps]  (from app/): the four PHYLLO heads side by side, SEED, SUNFLOWER, PINWHEEL and
// SPOKES, over one full two-minute drift played eight times as fast (#2931). The real resolver, drawn by the app's renderer.
import { writeFileSync } from "node:fs";
import { createLiveResolver } from "../../../app/src/gl/liveResolve.mjs";
import { buildSceneContract } from "../../../app/src/gl/sceneContract.js";
import { DEFAULT_LAYOUT_PARAMS } from "../../../app/src/data/layout-modes.js";
import {
  PHYLLO_FORMS,
  PHYLLO_DRIFT_SEC,
} from "../../../app/src/engine/phylloDrift.mjs";
import {
  renderAccumViaGL,
  closeGlDriver,
} from "../../../app/src/gl/parity/glDriver.mjs";
import { encodePng } from "../../../tools/gl-inspector/rig/lib/rig.mjs";

const [dir, share = "0/1", fps = "20"] = process.argv.slice(2);
const [part, of] = share.split("/").map(Number);
const FAST = 8;
const FRAMES = Math.round((PHYLLO_DRIFT_SEC / FAST) * Number(fps));
const input = (phylloForm, sec) => ({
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
  seed: 11,
  paletteId: "neon-brood",
  paletteOverrides: null,
  userPalettes: [],
  layoutParams: {
    ...DEFAULT_LAYOUT_PARAMS,
    mode: "phyllotaxis",
    layoutLaw: 1,
    phylloDrift: 1,
    phylloForm,
    count: 320,
    density: 100,
    jitter: 0,
    kinemeBreath: 0,
    kinemeDrift: 0,
  },
  caGrid: null,
  enabledAssets: { geo_circle_01: true },
  assetWeightOverrides: {},
  customAssets: [],
  quality: "balanced",
  lockedParams: {},
  loopTimeMs: sec * 1000,
  dtSec: 1 / 60,
  scaleMul: 1,
  alphaBoost: 0,
  effectiveScale: [0.04, 0.3],
  effectiveAlpha: [100, 100],
  phraseWrapGen: 0,
  attractor: null,
  mixSeconds: 0,
  beatMs: 500,
});
const heads = PHYLLO_FORMS.map((form, i) => ({
  form,
  i,
  r: createLiveResolver({ garden: 0 }),
}));
for (let at = part; at < FRAMES; at += of) {
  const sec = (at / Number(fps)) * FAST;
  const layers = heads.map(({ form, i, r }) => ({
    i,
    layer: r.resolveLayers(input(form, sec))[0],
  }));
  const items = layers.flatMap(({ i, layer }) =>
    layer.items.map(({ glow, ...it }) => ({
      ...it,
      key: `${i}-${it.key ?? ""}`,
      x: (it.x - 500) * 0.49 + 300 + 400 * (i % 2),
      y: (it.y - 350) * 0.49 + 176 + 348 * Math.floor(i / 2),
      scale: it.scale * 0.49,
      scaleY: it.scale * 0.49, // round marks, so the arms read,
    })),
  );
  const contract = buildSceneContract({
    doc: {
      seed: 11,
      layers: [{ id: "a", type: "content" }],
      paletteId: "neon-brood",
    },
    resolvedLayers: JSON.parse(JSON.stringify([{ ...layers[0].layer, items }])),
    caps: null,
    accum: null,
  });
  const img = await renderAccumViaGL([contract], {
    width: 800,
    height: 560,
    bg: "#101010",
    fade: 0,
  });
  writeFileSync(
    `${dir}/${String(at).padStart(3, "0")}.png`,
    encodePng(800, 560, img.pixels, 4),
  );
}
await closeGlDriver();
