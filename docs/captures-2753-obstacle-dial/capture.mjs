// node docs/captures-2753-obstacle-dial/capture.mjs  (from app/) — the swarm round the pointer at OBSTACLE 0 / 0.5 / 1.
// The REAL resolver (motion law v1, seed 2753, 150 particles, pointer held at 500,350 in the 1000x700 scene) drawn by the app's own
// GL renderer (software GL). Each still is WINDOW frames through ACCUM, so a mark's path shows; nothing is scripted. The window is
// picked the same way for every dial: of frames 300-1800, the one with the most marks within 180 units of the pointer. The small
// white cross is the pointer, added to the picture afterwards.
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

const HAND = { x: 500, y: 350 };
const FRAMES = 1800;
const FROM = 300;
const WINDOW = 45;
const SCENES = {
  murmuration: { mode: "murmuration", behave: "flock" },
  flock: { mode: "hype", behave: "flock", wind: 1 },
};
const doc = {
  seed: 2753,
  layers: [{ id: "lyr-a", type: "content" }],
  paletteId: "bone",
};

function frames(scene, obstacle) {
  const r = createLiveResolver({ motionLaw: 1 });
  const layoutParams = normalizeLayoutParams({
    ...DEFAULT_LAYOUT_PARAMS,
    ...scene,
    particleCount: 150,
    scale: { x: [0.12, 0.2], y: [0.12, 0.2] },
    obstacle,
  });
  const all = [];
  for (let f = 0; f < FRAMES; f++) {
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
      seed: 2753,
      paletteId: "bone",
      paletteOverrides: null,
      userPalettes: [],
      layoutParams,
      caGrid: null,
      enabledAssets: { geo_circle_01: true },
      assetWeightOverrides: {},
      customAssets: [],
      quality: "balanced",
      lockedParams: {},
      loopTimeMs: f * (1000 / 60),
      dtSec: 1 / 60,
      scaleMul: 1,
      alphaBoost: 0,
      effectiveScale: [0.12, 0.2],
      effectiveAlpha: [80, 100],
      phraseWrapGen: 0,
      attractor: HAND,
      mixSeconds: 0,
      beatMs: 500,
    });
    if (f >= FROM) all.push(JSON.stringify(layers));
  }
  r.dispose();
  const seen = all.map((l) => {
    const d = JSON.parse(l)[0].items.map((it) =>
      Math.hypot(it.x - HAND.x, it.y - HAND.y),
    );
    return {
      close: d.filter((x) => x < 50).length,
      near: d.filter((x) => x < 180).length,
    };
  });
  let best = { at: 0, near: -1 };
  for (let a = 0; a + WINDOW <= all.length; a++) {
    const near = seen.slice(a, a + WINDOW).reduce((n, x) => n + x.near, 0);
    if (near > best.near) best = { at: a, near };
  }
  const tail = all
    .slice(best.at, best.at + WINDOW)
    .map((l) =>
      buildSceneContract({
        doc,
        resolvedLayers: JSON.parse(l),
        caps: null,
        accum: null,
      }),
    );
  return {
    tail,
    frame: FROM + best.at,
    close: seen.reduce((n, x) => n + x.close, 0) / seen.length,
  };
}

/** The pointer's cross, 13 px, on the finished pixels. */
function cross(img) {
  const cx = Math.round((HAND.x / 1000) * img.width);
  const cy = Math.round((HAND.y / 700) * img.height);
  for (let k = -6; k <= 6; k++)
    for (const [x, y] of [
      [cx + k, cy],
      [cx, cy + k],
    ])
      img.pixels.set([255, 255, 255, 255], (y * img.width + x) * 4);
  return img;
}

const stats = {};
for (const [name, scene] of Object.entries(SCENES))
  for (const dial of [0, 0.5, 1]) {
    const { tail, close, frame } = frames(scene, dial);
    const img = cross(
      await renderAccumViaGL(tail, {
        width: 900,
        height: 630,
        bg: "#101010",
        fade: 0.93,
      }),
    );
    const file = `${name}-${dial * 100}.png`;
    writeFileSync(
      new URL(`./${file}`, import.meta.url),
      encodePng(img.width, img.height, img.pixels, 4),
    );
    stats[file] = {
      firstFrame: frame,
      meanMarksWithin50: Math.round(close * 100) / 100,
    };
  }
await closeGlDriver();
writeFileSync(
  new URL("./stats.json", import.meta.url),
  `${JSON.stringify(stats, null, 2)}\n`,
);
console.log(JSON.stringify(stats));
