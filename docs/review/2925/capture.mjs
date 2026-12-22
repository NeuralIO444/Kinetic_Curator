// node ../docs/review/2925/capture.mjs <frames dir> [part/of]  (from app/): HYPE on top, DEEP below; before on the left, after on
// the right (#2925). Four real resolvers, the two voices as they ship, drawn as one picture by the app's renderer. No trails.
import { writeFileSync } from "node:fs";
import { createLiveResolver } from "../../../app/src/gl/liveResolve.mjs";
import { buildSceneContract } from "../../../app/src/gl/sceneContract.js";
import { DEFAULT_LAYOUT_PARAMS } from "../../../app/src/data/layout-modes.js";
import { FLAGSHIP_VOICES } from "../../../app/src/data/voices.js";
import {
  renderAccumViaGL,
  closeGlDriver,
} from "../../../app/src/gl/parity/glDriver.mjs";
import { encodePng } from "../../../tools/gl-inspector/rig/lib/rig.mjs";

const [dir, share = "0/1"] = process.argv.slice(2);
const [part, of] = share.split("/").map(Number);
const FPS = 20;
const SECONDS = 8;
const WARM = 12; // seconds flown before the clip starts
const POOL = { hype: ['geo_tri_01', 'geo_circle_01'], murmuration: ['geo_tri_01'] };
// fewer and smaller than the voices ship, so one bird can be followed
const FLOCK = { hype: [10, 0.45], murmuration: [110, 0.5] };

const panes = ["hype", "murmuration"].flatMap((id, row) =>
  [false, true].map((calm, col) => {
    const { params } = FLAGSHIP_VOICES.find((v) => v.id === id);
    const { layoutLaw, ...lp } = { ...DEFAULT_LAYOUT_PARAMS, ...params, particleCount: FLOCK[id][0] };
    const r = createLiveResolver({ garden: 0 });
    const step = (f) =>
      r.resolveLayers({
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
        seed: 77,
        paletteId: "neon-brood",
        paletteOverrides: null,
        userPalettes: [],
        layoutParams: calm ? { ...lp, layoutLaw: 1 } : lp,
        caGrid: null,
        enabledAssets: Object.fromEntries(POOL[id].map((a) => [a, true])),
        assetWeightOverrides: {},
        customAssets: [],
        quality: "balanced",
        lockedParams: {},
        loopTimeMs: (f * 1000) / 60,
        dtSec: 1 / 60,
        scaleMul: FLOCK[id][1],
        alphaBoost: 0,
        effectiveScale: params.scale,
        effectiveAlpha: [90, 100],
        phraseWrapGen: 0,
        attractor: null,
        mixSeconds: 0,
        beatMs: 500,
        frameClock: {
          law: 6,
          beatPos: f / 30,
          motionBeats: f / 30,
          bpm: 120,
          rateStep: 1,
        },
      })[0];
    return { row, col, step };
  }),
);

for (let f = 0; f < (WARM + SECONDS) * 60; f++) {
  const layers = panes.map((p) => ({ ...p, layer: p.step(f) }));
  const at = (f - WARM * 60) / (60 / FPS);
  if (at < 0 || !Number.isInteger(at) || at % of !== part) continue;
  const items = layers.flatMap(({ row, col, layer }) =>
    layer.items
      .filter((it) => it.x > 40 && it.x < 960 && it.y > 40 && it.y < 660)
      .map(({ glow, ...it }) => ({
        ...it,
        key: `${row}${col}-${it.key ?? ""}`,
        x: it.x * 0.49 + col * 510,
        y: it.y * 0.49 + row * 357,
        scale: it.scale * 0.49,
        scaleY: (it.scaleY ?? it.scale) * 0.49,
      })),
  );
  const contract = buildSceneContract({
    doc: {
      seed: 77,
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
