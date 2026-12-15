// capture.mjs — teamLab TL2.1 (#2736) review captures: the live stage with no FX, halo, bloom, and both.
//
//   node docs/captures-2736-bloom-fx/capture.mjs <before-dist> <after-dist> [<full-res-dir>]
//
// <before-dist> is a build of agent2/2735-governor-relax (TL1.4, 91bb006): no bloom exists. <after-dist> is this
// branch's build. The same #2781 machinery as the TL1.4 capture (static server, factory boot with the governor off,
// the pinned recipe through the agent-UI bridge, the fixed-step still); every image is the app's PRESENTED FRAME
// (window.__kcPresentedGrid), headless Chromium, software GL — the running instrument, not a resolver render.
//
// There is no menu path to bloom yet (the deal/menu wiring is TL2.2, #2737), so the FX layer is written straight to the
// store, the way a loaded project would carry it: one FX layer whose effects list is the variant. Variants:
//   before build:  none, halo                      (what the stage did before bloom existed)
//   after build:   none, halo, bloom, halo+bloom
// A fresh page per variant (the swarm is chaotic; one page, one variant, the same recipe and the same frame count).
// Checks the script makes itself: none(before) == none(after) and halo(before) == halo(after), frame for frame
// (sha256) — the legacy path is byte-identical with bloom registered.
// The READOUT: mean OKLCH chroma of the top 5% luminance pixels of the presented frame (sRGB -> linear -> OKLab), the
// issue's measure, on the real scene.
import { createRequire } from "node:module";
import { writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const GL = path.join(ROOT, "tools/gl-inspector");
const { serveStatic } = await import(path.join(GL, "bench/lib/serve.mjs"));
const { openScenePage, loadAndStill, gridToFrame } = await import(path.join(GL, "bench/lib/scenePage.mjs"));
const { encodePng } = await import(path.join(GL, "rig/lib/rig.mjs"));
const { topLuminanceChroma } = await import(path.join(ROOT, "app/src/fx/bloomMath.mjs"));
const { chromium } = createRequire(path.join(ROOT, "app/package.json"))("playwright");

const BASE_PATH = "/Kinetic_Curator/";
const [BEFORE, AFTER, FULL_ARG] = process.argv.slice(2);
if (!BEFORE || !AFTER) {
  console.error("usage: node capture.mjs <before-dist> <after-dist> [<full-res-dir>]");
  process.exit(2);
}
const FULL = path.resolve(FULL_ARG || path.join(os.tmpdir(), "tl21-full"));
const HALO = { kind: "halo", params: { amount: 0.8, radius: 24, threshold: 0.3, vignette: 0 } };
const BLOOM = { kind: "bloom", params: { gate: 0.08, intensity: 1, radius: 24, soften: 0.35 } };
const VARIANTS = {
  none: [],
  halo: [HALO],
  bloom: [BLOOM],
  both: [HALO, BLOOM],
};
const SCENES = [
  { name: "swarm-neon", layoutMode: "swarm", paletteId: "neon-brood", seed: 240294, count: 300 },
  { name: "fibonacci-neon", layoutMode: "fibonacci", paletteId: "neon-brood", seed: 240294, count: 160 },
];
const GROUND = "#050505"; // the issue's readout is "over black": the world ground, as the Hyperbloom recipe sets it
const sha = (b) => createHash("sha256").update(b).digest("hex");
const srgb2lin = (v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

async function grabFull() {
  const p = window.__kcPresentedGrid(1);
  const cells = Math.max(p.width, p.height);
  const full = window.__kcPresentedGrid(cells);
  const bytes = new Uint8Array(full.grid.length);
  for (let i = 0; i < full.grid.length; i++) bytes[i] = Math.max(0, Math.min(255, Math.round(full.grid[i])));
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return { width: full.width, height: full.height, cells, b64: btoa(s) };
}

async function runVariant(browser, dist, scene, variant, label) {
  const srv = await serveStatic(path.resolve(dist), BASE_PATH);
  const { ctx, page, errors } = await openScenePage(browser, srv.url, { viewport: { width: 1280, height: 800 } });
  try {
    await loadAndStill(
      page,
      { id: `tl21-${scene.name}`, ...scene, dishLife: false, dishFluid: false, evolve: false },
      { settleMs: 5000, warmup: 90, frames: 10 },
    );
    await page.evaluate(([effects, ground]) => {
      const store = window.__kcStore;
      store.setState((s) => ({ world: { ...s.world, ground } }));
      if (effects.length) {
        store.setState((s) => ({
          layers: [
            ...s.layers,
            { id: "fxcap", name: "FX 1", type: "fx", visible: true, effects, layerBlendMode: "normal", layerOpacity: 1 },
          ],
        }));
      }
    }, [VARIANTS[variant], GROUND]);
    await page.evaluate(() => window.__kcStill(150)); // the world ground soaks to black (measured: done by 120 frames) and the FX layer renders
    const g = await page.evaluate(grabFull);
    const rgb = gridToFrame(Buffer.from(g.b64, "base64"), g.width, g.height, g.cells);
    if (!rgb) throw new Error(`${label} ${variant}: frame did not invert`);
    const chain = await page.evaluate(() => window.__kcStore.getState().layers.filter((l) => l.type === "fx").map((l) => l.effects.map((e) => e.kind)));
    console.log(`[tl21] ${label} ${scene.name} ${variant}: ${g.width}x${g.height} fx=${JSON.stringify(chain)} errors=${errors.length}`);
    return { width: g.width, height: g.height, rgb, errors: errors.length, chain };
  } finally {
    await ctx.close();
    await srv.close();
  }
}

function readout(f) {
  const rgba = new Float32Array(f.width * f.height * 4);
  for (let i = 0, o = 0; i < f.width * f.height; i++, o += 4) {
    rgba[o] = srgb2lin(f.rgb[i * 3]);
    rgba[o + 1] = srgb2lin(f.rgb[i * 3 + 1]);
    rgba[o + 2] = srgb2lin(f.rgb[i * 3 + 2]);
    rgba[o + 3] = 1;
  }
  return Number(topLuminanceChroma(rgba).toFixed(4));
}
function meanLuma(f) {
  let s = 0;
  for (let i = 0; i < f.width * f.height; i++) s += 0.2126 * f.rgb[i * 3] + 0.7152 * f.rgb[i * 3 + 1] + 0.0722 * f.rgb[i * 3 + 2];
  return Number((s / (f.width * f.height)).toFixed(3));
}
function shrink(f, k) {
  const W = Math.floor(f.width / k);
  const H = Math.floor(f.height / k);
  const out = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      for (let ch = 0; ch < 3; ch++) {
        let sum = 0;
        for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) sum += f.rgb[((y * k + j) * f.width + x * k + i) * 3 + ch];
        out[(y * W + x) * 3 + ch] = Math.round(sum / (k * k));
      }
  return { rgb: out, w: W, h: H };
}
function sheet(frames, scale) {
  const tiles = frames.map((f) => shrink(f, scale));
  const G = 4;
  const W = tiles.length * tiles[0].w + (tiles.length + 1) * G;
  const H = tiles[0].h + 2 * G;
  const s = new Uint8Array(W * H * 3).fill(255);
  tiles.forEach((t, ci) => {
    for (let y = 0; y < t.h; y++)
      for (let x = 0; x < t.w; x++)
        for (let ch = 0; ch < 3; ch++) s[((G + y) * W + G + ci * (t.w + G) + x) * 3 + ch] = t.rgb[(y * t.w + x) * 3 + ch];
  });
  return encodePng(W, H, s);
}
function diffImage(a, b, gain) {
  const d = new Uint8Array(a.rgb.length);
  for (let i = 0; i < d.length; i++) d[i] = Math.min(255, Math.abs(a.rgb[i] - b.rgb[i]) * gain);
  const half = shrink({ rgb: d, width: a.width, height: a.height }, 2);
  return encodePng(half.w, half.h, half.rgb);
}

const browser = await chromium.launch();
const RS = {};
try {
  for (const scene of SCENES) {
    const R = { before: {}, after: {} };
    for (const v of ["none", "halo"]) R.before[v] = await runVariant(browser, BEFORE, scene, v, "before");
    for (const v of ["none", "halo", "bloom", "both"]) R.after[v] = await runVariant(browser, AFTER, scene, v, "after");
    // the run-to-run noise floor: the same build, the same recipe, a second page
    R.after.noneAgain = await runVariant(browser, AFTER, scene, "none", "after-repeat");
    RS[scene.name] = R;
  }
} finally {
  await browser.close();
}

mkdirSync(HERE, { recursive: true });
mkdirSync(FULL, { recursive: true });
const out = { ground: GROUND, scenes: {} };
for (const scene of SCENES) {
  const R = RS[scene.name];
  const o = { recipe: scene, variants: {}, fullRes: {}, files: {} };
  const hashes = {};
  for (const [build, vs] of Object.entries(R)) {
    for (const [v, f] of Object.entries(vs)) {
      const png = encodePng(f.width, f.height, f.rgb);
      const name = `${scene.name}--${build}--${v}.png`;
      writeFileSync(path.join(FULL, name), png);
      o.fullRes[name] = sha(png);
      hashes[`${build}/${v}`] = sha(png);
      o.variants[`${build}/${v}`] = { top5LuminanceChromaOKLCH: readout(f), meanLuma8bit: meanLuma(f), fx: f.chain, pageErrors: f.errors };
    }
  }
  const delta = (a, b) => {
    let s = 0;
    for (let i = 0; i < a.rgb.length; i++) s += Math.abs(a.rgb[i] - b.rgb[i]);
    return Number((s / a.rgb.length).toFixed(4));
  };
  o.legacy = {
    noneBeforeEqualsAfter: hashes["before/none"] === hashes["after/none"],
    haloBeforeEqualsAfter: hashes["before/halo"] === hashes["after/halo"],
    meanAbsDelta_noneBeforeVsAfter: delta(R.before.none, R.after.none),
    meanAbsDelta_haloBeforeVsAfter: delta(R.before.halo, R.after.halo),
    runToRunNoiseFloor_noneVsNoneAgain: delta(R.after.none, R.after.noneAgain),
  };
  o.meanAbsDelta_bloomVsNone = delta(R.after.bloom, R.after.none);
  const A = R.after;
  o.files = {
    sheet: `${scene.name}--contact-sheet.png`,
    bloomMinusNone: `${scene.name}--bloom-minus-none-x4-half.png`,
    haloMinusNone: `${scene.name}--halo-minus-none-x4-half.png`,
  };
  writeFileSync(path.join(HERE, o.files.sheet), sheet([A.none, A.halo, A.bloom, A.both], 4));
  writeFileSync(path.join(HERE, o.files.bloomMinusNone), diffImage(A.bloom, A.none, 4));
  writeFileSync(path.join(HERE, o.files.haloMinusNone), diffImage(A.halo, A.none, 4));
  out.scenes[scene.name] = o;
}
writeFileSync(path.join(HERE, "capture.json"), JSON.stringify(out, null, 1));
for (const [n, o] of Object.entries(out.scenes))
  console.log(n, JSON.stringify({ legacy: o.legacy, readout: Object.fromEntries(Object.entries(o.variants).map(([k, v]) => [k, v.top5LuminanceChromaOKLCH])) }));
