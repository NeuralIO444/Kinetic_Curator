// node docs/captures-2740-lifecycle/capture.mjs  (from app/) — resolver-level 60 s capture, LIFECYCLE on vs off.
// Script: 60 s at 120 BPM (beat 500 ms). 0-10 s: 60 marks stand. 10 s: a CUT to 36. 30 s: a DEAL back to 60. A hand touch at 45 s.
// Writes timeline.json: per sampled frame the item count, the alpha/scale floor and how many marks are mid-lifecycle.
import { writeFileSync } from "node:fs";
import { createLiveResolver } from "../../app/src/gl/liveResolve.mjs";
import { DEFAULT_LAYOUT_PARAMS } from "../../app/src/data/layout-modes.js";

const L = {
  id: "lyr-a",
  name: "a",
  visible: true,
  layerBlendMode: "normal",
  layerOpacity: 1,
};
const input = (ms, count, extra) => ({
  canvasW: 1280,
  canvasH: 720,
  layers: [L],
  activeLayerId: "lyr-a",
  layerSnapshots: {},
  seed: 7,
  paletteId: "bone",
  userPalettes: [],
  enabledAssets: {
    geo_circle_01: true,
    geo_square_01: true,
    org_blob_01: true,
  },
  assetWeightOverrides: {},
  customAssets: [],
  lockedParams: {},
  scaleMul: 1,
  alphaBoost: 0,
  assetAttach: {},
  loopTimeMs: ms,
  dtSec: 1 / 30,
  beatMs: 500,
  layoutParams: {
    ...DEFAULT_LAYOUT_PARAMS,
    mode: "grid",
    count,
    scale: [0.4, 0.8],
    kinemeBreath: 0,
    kinemePulse: 0,
    kinemeDrift: 0,
  },
  ...extra,
});
const countAt = (s) => (s >= 30 ? 60 : s >= 10 ? 36 : 60);
const runOne = (on) => {
  const r = createLiveResolver();
  const rows = [];
  let prev = null;
  let maxStep = 0;
  let popOut = 0; // the biggest alpha an item had on the frame before it vanished
  let popIn = 0; // the biggest scale an item had on the frame it first appeared
  for (let f = 0; f <= 60 * 30; f++) {
    const s = f / 30;
    const extra = on ? { lifecycle: true } : {};
    if (on && f >= 45 * 30 && f < 45 * 30 + 3) {
      const t = prev?.items?.[5];
      if (t) extra.lifecycleHand = { x: t.x, y: t.y };
    }
    const items = r.resolveLayers(input(s * 1000, countAt(s), extra))[0].items;
    if (prev) {
      maxStep = Math.max(maxStep, Math.abs(items.length - prev.items.length));
      const now = new Set(items.map((i) => i.key));
      const was = new Set(prev.items.map((i) => i.key));
      for (const i of prev.items)
        if (!now.has(i.key)) popOut = Math.max(popOut, i.alpha);
      for (const i of items)
        if (!was.has(i.key))
          popIn = Math.max(popIn, i.scale / (i.baseScale || 1));
    }
    prev = { items };
    if (f % 15 === 0)
      rows.push({
        s,
        n: items.length,
        fading: items.filter((i) => i.alpha < 20).length,
        small: items.filter((i) => i.scale < 0.1).length,
      });
  }
  return {
    rows,
    maxStep,
    popOutAlpha: +popOut.toFixed(2),
    popInScale: +popIn.toFixed(3),
  };
};
const off = runOne(false);
const on = runOne(true);
writeFileSync(
  new URL("./timeline.json", import.meta.url),
  JSON.stringify(
    { script: "cut 60→36 at 10 s, deal 36→60 at 30 s, touch at 45 s", off, on },
    null,
    1,
  ),
);
console.log(
  "count step off",
  off.maxStep,
  "on",
  on.maxStep,
  "| vanish alpha off",
  off.popOutAlpha,
  "on",
  on.popOutAlpha,
  "| appear scale off",
  off.popInScale,
  "on",
  on.popInScale,
);
console.log(
  "n at 10/11/13/18/25/30/32/40/46/52 s (off|on):",
  [10, 11, 13, 18, 25, 30, 32, 40, 46, 52]
    .map(
      (s) =>
        `${off.rows.find((r) => r.s === s)?.n}|${on.rows.find((r) => r.s === s)?.n}`,
    )
    .join("  "),
);
