// capture.mjs — #2795 blue-noise dither review captures: Bayer vs STBN.
//
//   node docs/captures-2795-bluenoise/capture.mjs [ramp|ink|film|accum|all]
//
// (One pair per process keeps the SwiftShader page's memory bounded in a
// small sandbox; 'all' is fine on a roomy machine.)
//
// Four pairs, all rendered with the production resolve (SwiftShader
// software GL, the parity harness's renderer):
//   ramp-*          a 0→8% grey ramp over a dark ground, straight out of
//                   the resolve probe (parity/stbnProbe.html) at frame 3
//   accum-leave-*   an ACCUM sequence: 6 frames of INK NEBULA marks, then
//                   30 empty frames at the production fade 0.88 — the tail
//                   is the fade into black, ghosts at 1–6/255
//   ink-nebula-*    the INK NEBULA composition as a still (1000×700)
//   film-pair-*     INK NEBULA under FILM: FILM's own STBN selection vs
//                   the same FILM contract forced back to Bayer through
//                   the resolve-options seam (the cross-lane pair)
// Every pair also gets a zoomed crop (nearest-neighbour upscale) of a dim
// gradient window, chosen by scan: the darkest 96×96 window whose mean
// red sits in the dither's home range. The script prints the byte-diff
// count for each pair — the README records them.
import { mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const A = (p) => path.join(HERE, "../../app", p);
const { resolveLayers, whenSwarmWasmReady } = await import(
  path.join(HERE, "../../studio/render.mjs")
);
const { buildSceneContract } = await import(A("src/gl/sceneContract.js"));
const { getRenderCaps } = await import(A("src/data/quality.js"));
const { renderExportViaGL, renderAccumViaGL, openHarnessPage, closeGlDriver } =
  await import(A("src/gl/parity/glDriver.mjs"));
const { writePngFile } = await import(A("src/gl/png.mjs"));
const { DEFAULT_LAYOUT_PARAMS } = await import(A("src/data/layout-modes.js"));
const { ASSETS } = await import(A("src/data/assets/index.js"));

mkdirSync(HERE, { recursive: true });
const sha = (b) => createHash("sha256").update(b).digest("hex").slice(0, 12);
const diffCount = (a, b) => {
  let n = 0;
  for (let i = 0; i < a.length; i += 4)
    if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) n++;
  return n;
};
const save = (name, pixels, w, h) => {
  writePngFile(path.join(HERE, name), pixels, w, h);
  console.log(`  ${name}  sha ${sha(pixels)}`);
};

// A dim-gradient window: the 96×96 (or given) window whose mean red is in
// [lo, hi] with some variance — where the last bits live. Deterministic.
function dimWindow(pixels, w, h, size = 96, lo = 3, hi = 20) {
  let best = null;
  for (let y = 0; y + size <= h; y += 16)
    for (let x = 0; x + size <= w; x += 16) {
      let sum = 0;
      let sum2 = 0;
      let cnt = 0;
      for (let yy = y; yy < y + size; yy += 3)
        for (let xx = x; xx < x + size; xx += 3) {
          const v = pixels[(yy * w + xx) * 4];
          sum += v;
          sum2 += v * v;
          cnt++;
        }
      const mean = sum / cnt;
      const sd = Math.sqrt(Math.max(0, sum2 / cnt - mean * mean));
      if (mean >= lo && mean <= hi && sd > 0.8 && (!best || sd > best.sd))
        best = { x, y, mean, sd };
    }
  return best || { x: 0, y: 0, mean: 0, sd: 0 };
}

function cropZoom(pixels, w, { x, y }, size, zoom) {
  const out = new Uint8Array(size * zoom * size * zoom * 4);
  for (let yy = 0; yy < size * zoom; yy++)
    for (let xx = 0; xx < size * zoom; xx++) {
      const sx = x + Math.floor(xx / zoom);
      const sy = y + Math.floor(yy / zoom);
      const s = (sy * w + sx) * 4;
      const d = (yy * size * zoom + xx) * 4;
      out[d] = pixels[s];
      out[d + 1] = pixels[s + 1];
      out[d + 2] = pixels[s + 2];
      out[d + 3] = 255;
    }
  return { pixels: out, w: size * zoom, h: size * zoom };
}

// ── the INK NEBULA doc (the composition preset as a project) ──────────
// The asset set is the preset's own world (organic blobs/drops + dots),
// not the whole library: the capture sandbox's SwiftShader page cannot
// hold the full-library atlas, and the nebula never deals the rest.
const NEBULA_ASSETS = new Set([
  "org_blob_01",
  "org_blob_02",
  "org_blob_03",
  "org_blob_04",
  "org_blob_05",
  "org_drop_01",
  "org_drop_02",
  "org_blob_outline_01",
  "org_blob_dotted_01",
  "dot_single_01",
  "dot_field_01",
  "dot_ring_01",
  "geo_circle_01",
  "geo_circle_02",
]);
const enabledAssets = Object.fromEntries(
  ASSETS.map((a) => [a.id, NEBULA_ASSETS.has(a.id)]),
);
const inkDoc = (over = {}) => ({
  version: 1,
  seed: 0x2795,
  paletteId: "ink-nebula",
  paletteOverrides: null,
  layoutParams: {
    ...DEFAULT_LAYOUT_PARAMS,
    lifeDrift: 0,
    mode: "flow",
    count: 320,
    scale: [0.3, 1.2],
    rotate: [-45, 45],
    alpha: [30, 90],
    zTiers: 4,
    jitter: 14,
    density: 88,
  },
  enabledAssets,
  quality: "balanced",
  layers: [
    {
      id: "bg",
      name: "BG",
      type: "content",
      visible: true,
      layerBlendMode: "normal",
      layerOpacity: 1,
    },
  ],
  activeLayerId: "bg",
  layerSnapshots: {},
  ...over,
});

await whenSwarmWasmReady();
const caps = getRenderCaps("balanced", false);
const contractFor = (doc) => {
  const resolvedLayers = resolveLayers(doc, { caps });
  return {
    contract: buildSceneContract({ doc, resolvedLayers, caps }),
    resolvedLayers,
    bg: resolvedLayers[0]?.palette?.bg || "#000000",
  };
};
const ONLY = process.argv[2] || "all";
const want = (name) => ONLY === "all" || ONLY === name;

// ── 1. the ramp pair (resolve probe) ──────────────────────────────────
if (want("ramp")) {
  console.log("ramp pair (probe, 512×128, frame 3):");
  const { page, close } = await openHarnessPage("/parity/stbnProbe.html");
  try {
    const render = async (mode) => {
      const r = await page.evaluate((arg) => window.__kcStbnResolve(arg), {
        w: 512,
        h: 128,
        mode,
        frame: 3,
        max: 0.08,
      });
      const px = Buffer.from(r.pixelsB64, "base64");
      // readPixels order is bottom-first; flip for display
      const out = new Uint8Array(px.length);
      for (let y = 0; y < 128; y++)
        out.set(
          px.subarray((127 - y) * 512 * 4, (128 - y) * 512 * 4),
          y * 512 * 4,
        );
      return out;
    };
    const bayer = await render("bayer");
    const stbn = await render("stbn");
    save("ramp-bayer.png", bayer, 512, 128);
    save("ramp-stbn.png", stbn, 512, 128);
    console.log(
      `  pair differs at ${diffCount(bayer, stbn)} of ${512 * 128} pixels`,
    );
    const win = { x: 104, y: 32 };
    for (const [name, px] of [
      ["ramp-bayer", bayer],
      ["ramp-stbn", stbn],
    ]) {
      const c = cropZoom(px, 512, win, 64, 6);
      save(`${name}-crop.png`, c.pixels, c.w, c.h);
    }
  } finally {
    await close();
  }
}

// ── 2. INK NEBULA still pair + the FILM pair (800×560 in this sandbox) ─
const ink = contractFor(inkDoc());
const inkStbn = contractFor(inkDoc({ dither: "stbn" }));
if (want("ink")) {
  console.log("ink nebula pair (800×560):");
  const inkBayerPx = (
    await renderExportViaGL(ink.contract, {
      width: 800,
      height: 560,
      bg: ink.bg,
    })
  ).pixels;
  const inkStbnPx = (
    await renderExportViaGL(inkStbn.contract, {
      width: 800,
      height: 560,
      bg: inkStbn.bg,
    })
  ).pixels;
  save("ink-nebula-bayer.png", inkBayerPx, 800, 560);
  save("ink-nebula-stbn.png", inkStbnPx, 800, 560);
  console.log(
    `  pair differs at ${diffCount(inkBayerPx, inkStbnPx)} of ${800 * 560} pixels`,
  );
  const win = dimWindow(inkStbnPx, 800, 560);
  console.log(
    `  crop window at (${win.x}, ${win.y}), mean ${win.mean.toFixed(1)}`,
  );
  for (const [name, px] of [
    ["ink-nebula-bayer", inkBayerPx],
    ["ink-nebula-stbn", inkStbnPx],
  ]) {
    const c = cropZoom(px, 800, win, 96, 5);
    save(`${name}-crop.png`, c.pixels, c.w, c.h);
  }
}

if (want("film")) {
  console.log("film pair (INK NEBULA under FILM, 800×560):");
  const film = contractFor(inkDoc({ film: true }));
  const filmAutoPx = (
    await renderExportViaGL(film.contract, {
      width: 800,
      height: 560,
      bg: film.bg,
    })
  ).pixels;
  const filmBayerPx = (
    await renderExportViaGL(film.contract, {
      width: 800,
      height: 560,
      bg: film.bg,
      resolveOpts: { ditherMode: "bayer" },
    })
  ).pixels;
  save("film-stbn.png", filmAutoPx, 800, 560);
  save("film-bayer.png", filmBayerPx, 800, 560);
  console.log(
    `  pair differs at ${diffCount(filmAutoPx, filmBayerPx)} of ${800 * 560} pixels`,
  );
  const win = dimWindow(filmAutoPx, 800, 560);
  console.log(
    `  crop window at (${win.x}, ${win.y}), mean ${win.mean.toFixed(1)}`,
  );
  for (const [name, px] of [
    ["film-bayer", filmBayerPx],
    ["film-stbn", filmAutoPx],
  ]) {
    const c = cropZoom(px, 800, win, 96, 5);
    save(`${name}-crop.png`, c.pixels, c.w, c.h);
  }
}

// ── 3. the ACCUM LEAVE fade pair ──────────────────────────────────────
if (want("accum")) {
  console.log(
    "accum leave fade pair (640×448, 6 drawn + 30 empty frames, fade 0.88):",
  );
  const W = 640;
  const H = 448;
  const pair = {};
  for (const [name, built] of [
    ["bayer", ink],
    ["stbn", inkStbn],
  ]) {
    const empty = buildSceneContract({
      doc: inkDoc(name === "stbn" ? { dither: "stbn" } : {}),
      resolvedLayers: built.resolvedLayers.map((l) => ({ ...l, items: [] })),
      caps,
    });
    const frames = [...Array(6).fill(built.contract), ...Array(30).fill(empty)];
    pair[name] = (
      await renderAccumViaGL(frames, {
        width: W,
        height: H,
        bg: built.bg,
        fade: 0.88,
      })
    ).pixels;
    save(`accum-leave-${name}.png`, pair[name], W, H);
  }
  console.log(
    `  pair differs at ${diffCount(pair.bayer, pair.stbn)} of ${W * H} pixels`,
  );
  const win = dimWindow(pair.stbn, W, H, 96, 2, 16);
  console.log(
    `  crop window at (${win.x}, ${win.y}), mean ${win.mean.toFixed(1)}`,
  );
  for (const name of ["bayer", "stbn"]) {
    const c = cropZoom(pair[name], W, win, 96, 5);
    save(`accum-leave-${name}-crop.png`, c.pixels, c.w, c.h);
  }
}

await closeGlDriver();
console.log("captures done");
