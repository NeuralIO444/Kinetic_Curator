// node ../docs/review/2903/capture.mjs [frames dir] [part/of]  (from app/) — WEAVE on the live stage (#2903).
// The real resolver (garden law 9) drawn by the app's own renderer. stills.png: desktop on top, phone below; left to right
// one phrase at home, the front halfway, the height of the pass, home again. With a directory: one phrase at 15 fps.
import { writeFileSync } from 'node:fs';
import { createLiveResolver } from '../../../app/src/gl/liveResolve.mjs';
import { buildSceneContract } from '../../../app/src/gl/sceneContract.js';
import { DEFAULT_LAYOUT_PARAMS, normalizeLayoutParams } from '../../../app/src/data/layout-modes.js';
import { renderAccumViaGL, closeGlDriver } from '../../../app/src/gl/parity/glDriver.mjs';
import { morphOut } from '../../../app/src/engine/weave.mjs';
import { PHRASE_BEATS } from '../../../app/src/engine/garden.js';
import { encodePng } from '../../../tools/gl-inspector/rig/lib/rig.mjs';

// Two styles, solid shapes, so who paints over whom is easy to read.
const POOL = ['hae_medusa_01', 'hae_starfish_01', 'hae_fern_01', 'geo_circle_01', 'geo_square_01', 'geo_hex_01', 'geo_tri_01'];
const SEED = 2903;
let P = 1;
while (morphOut(SEED, P)) P++;
const START = P * PHRASE_BEATS;

function input(beat, W, H, count, scale) {
  return {
    layers: [{ id: 'lyr-a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 }],
    activeLayerId: 'lyr-a',
    layerSnapshots: {},
    seed: SEED,
    paletteId: 'hydra',
    paletteOverrides: null,
    userPalettes: [],
    layoutParams: normalizeLayoutParams({
      ...DEFAULT_LAYOUT_PARAMS,
      mode: 'poisson',
      count,
      density: 100,
      overlap: true,
      scale: { x: scale, y: scale },
    }),
    canvasW: W,
    canvasH: H,
    castOn: true,
    caGrid: null,
    enabledAssets: Object.fromEntries(POOL.map((id) => [id, true])),
    assetWeightOverrides: {},
    customAssets: [],
    quality: 'balanced',
    lockedParams: {},
    loopTimeMs: beat * 500,
    dtSec: 1 / 30,
    scaleMul: 1,
    alphaBoost: 0,
    effectiveScale: scale,
    effectiveAlpha: [100, 100],
    phraseWrapGen: 0,
    attractor: null,
    mixSeconds: 0,
    beatMs: 500,
    frameClock: { law: 1, beatPos: beat, motionBeats: beat, bpm: 120, rateStep: 1 },
  };
}
/** The scenes at `beats` (into the phrase), one resolver stepped at 15 fps from the phrase's start. */
function scenes(beats, W, H, count, scale) {
  const r = createLiveResolver({ motionLaw: 1 });
  const out = [];
  let next = 0;
  for (let f = 0; next < beats.length; f++) {
    const into = f / 7.5;
    const layers = r.resolveLayers(input(START + into, W, H, count, scale));
    if (into + 1e-9 < beats[next]) continue;
    next++;
    out.push(
      buildSceneContract({
        doc: { seed: SEED, layers: [{ id: 'lyr-a', type: 'content' }], paletteId: 'hydra' },
        resolvedLayers: JSON.parse(JSON.stringify(layers)),
        caps: null,
        accum: null,
      }),
    );
  }
  r.dispose();
  return out;
}
const draw = (scene, width, height) => renderAccumViaGL([scene], { width, height, bg: '#101010', fade: 0 });

const DESK = [960, 600, 120, [0.7, 1.5]];
const PHONE = [390, 700, 70, [0.4, 0.9]];
const CLIP = [640, 400, 120, [0.7, 1.5]];
if (process.argv[2]) {
  // `part/of` lets several processes share the clip: software GL takes about ten seconds a frame.
  const [part, of] = (process.argv[3] ?? '0/1').split('/').map(Number);
  const beats = Array.from({ length: 120 }, (_, i) => i / 7.5);
  for (const [i, s] of scenes(beats, ...CLIP).entries()) {
    if (i % of !== part) continue;
    const img = await draw(s, CLIP[0], CLIP[1]);
    writeFileSync(`${process.argv[2]}/${String(i).padStart(3, '0')}.png`, encodePng(CLIP[0], CLIP[1], img.pixels, 4));
  }
} else {
  const beats = [0, 3.5, 7.5, 15.5];
  const GAP = 6;
  const sheetW = 4 * DESK[0] + 3 * GAP;
  const sheetH = DESK[1] + GAP + PHONE[1];
  const sheet = new Uint8Array(sheetW * sheetH * 4).fill(255);
  let top = 0;
  for (const [W, H, count, scale] of [DESK, PHONE]) {
    for (const [col, s] of scenes(beats, W, H, count, scale).entries()) {
      const img = await draw(s, W, H);
      for (let y = 0; y < H; y++)
        sheet.set(img.pixels.subarray(y * W * 4, (y + 1) * W * 4), ((top + y) * sheetW + col * (W + GAP)) * 4);
    }
    top += H + GAP;
  }
  writeFileSync(new URL('./stills.png', import.meta.url), encodePng(sheetW, sheetH, sheet, 4));
}
await closeGlDriver();
