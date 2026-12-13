// capture.mjs — teamLab TL1.3 (#2734) review captures: the live stage under v0 vs v1 speed/turn ceilings.
//
//   node docs/captures-2734-motion-ceilings/capture.mjs <before-dist> <after-dist> [<full-res-dir>]
//   node docs/captures-2734-motion-ceilings/capture.mjs --sheets <full-res-dir>   (rebuild the contact sheets only)
//
// <before-dist> is a build of agent2/2733-motion-transitions (TL1.2, a2fa038): the live law is v1 for transitions, but
// every speed and turn ceiling is still today's (v0) — particles.js's constants. <after-dist> is this branch's build: the
// same live law, now binding the v1 ceilings (0.6× today's). So the ONLY difference between the two is the ceilings.
//
// Same machinery as the #2781 capture rig (tools/gl-inspector/bench/lib): the static server, the factory boot with the
// governor off, the pinned recipe through the agent-UI bridge, the fixed-step still. Every image is the app's PRESENTED
// FRAME read through its own presented-frame path (window.__kcPresentedGrid at one cell per pixel), in headless Chromium
// with software GL — the running instrument, not a resolver render. Each case gets a fresh page (no state carried over).
//
// The scenes, driven to the fast end of their own controls (the bridge's LAYOUT_PARAM controls where the bridge has
// one, the store's setLayoutParam — the setter the bus calls — for WIND, which has no bridge control):
//   swarm-fast   swarm boids, 400 marks, NOISE SPEED 3, GRAVITY 5, DAMPING 0.99, WIND 3 — the cloud ceiling (8 → 4.8)
//   moth-fast    moth·hype, the same knobs, the pointer hovering a fixed point on the stage (the attractor, as a
//                performer's hover) — the moth speed (1.65 → 0.99) and turn (600 → 360 deg/s) ceilings. Without a pull
//                the moths cruise under 0.99 and the ceiling has nothing to bind
//   kineme-rate  fibonacci, KINEME RATE 4 — the drawn kineme clock's ceiling (4 → 2.4)
// Per case: a 120-frame settle, then one fixed-step still grabbing frames 0–8 (consecutive) and 30, 60. Committed: a
// contact sheet (frames 0, 4, 8, 30, 60 at 1/5 scale; top row before, bottom row after) and a TRAIL still per build — the mean of the 9 consecutive frames, so
// a mark's streak length reads as its speed. capture.json: the mean per-channel change between consecutive frames (a
// motion-energy proxy), and the sha256 of every full-resolution frame (kept outside the repo).
import { createRequire } from "node:module";
import { writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { createHash } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const GL = path.join(ROOT, "tools/gl-inspector");
const { serveStatic } = await import(path.join(GL, "bench/lib/serve.mjs"));
const { openScenePage, loadAndStill, gridToFrame } = await import(
  path.join(GL, "bench/lib/scenePage.mjs")
);
const { encodePng } = await import(path.join(GL, "rig/lib/rig.mjs"));
const { chromium } = createRequire(path.join(ROOT, "app/package.json"))(
  "playwright",
);

const BASE_PATH = "/Kinetic_Curator/";
const SHEETS_ONLY = process.argv[2] === "--sheets";
const [BEFORE, AFTER, FULL_ARG] = SHEETS_ONLY
  ? [null, null, process.argv[3]]
  : process.argv.slice(2);
if (!SHEETS_ONLY && (!BEFORE || !AFTER)) {
  console.error(
    "usage: node capture.mjs <before-dist> <after-dist> [<full-res-dir>]",
  );
  process.exit(2);
}
const FULL = path.resolve(FULL_ARG || path.join(os.tmpdir(), "tl13-full"));
const FAST = [
  ["build.noise-speed", 3],
  ["build.gravity", 5],
  ["build.damping", 0.99],
];
const CASES = [
  {
    name: "swarm-fast",
    layoutMode: "swarm",
    count: 400,
    acts: FAST,
    store: [["wind", 3]],
  },
  {
    name: "moth-fast",
    layoutMode: "hype",
    count: 400,
    acts: FAST,
    store: [["wind", 3]],
    hover: [0.35, 0.45],
  },
  {
    name: "kineme-rate",
    layoutMode: "fibonacci",
    count: 160,
    acts: [],
    store: [["kinemeRate", 4]],
  },
];
const GRABS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 30, 60];
const TRAIL = 9; // frames 0–8
const SHEET_COLS = [0, 4, 8, 30, 60];
const SHEET_SCALE = 5;
const LABELS = [
  ["before", "before-v0-ceilings"],
  ["after", "after-v1-ceilings"],
];

function grabCaseInPage(grabs) {
  const probe = () => window.__kcPresentedGrid(1);
  const grabFull = () => {
    const p = probe();
    const cells = Math.max(p.width, p.height);
    const full = window.__kcPresentedGrid(cells);
    const bytes = new Uint8Array(full.grid.length);
    for (let i = 0; i < full.grid.length; i++)
      bytes[i] = Math.max(0, Math.min(255, Math.round(full.grid[i])));
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000)
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return {
      width: full.width,
      height: full.height,
      n: full.n,
      cells,
      b64: btoa(s),
    };
  };
  return new Promise((resolve) => {
    const n0 = probe().n;
    const want = [...grabs];
    const out = [];
    if (want[0] === 0) {
      out.push({ want: 0, at: 0, ...grabFull() });
      want.shift();
    }
    let done = false;
    const still = window.__kcStill(want[want.length - 1] + 2).then(() => {
      done = true;
    });
    const tick = () => {
      const k = probe().n - n0;
      while (want.length && k >= want[0])
        out.push({ want: want.shift(), at: k, ...grabFull() });
      if (want.length && !done) requestAnimationFrame(tick);
      else
        still.then(() => {
          const lp = window.__kcStore.getState().layoutParams;
          resolve({
            grabs: out,
            params: {
              mode: lp.mode,
              count: lp.count,
              noiseSpeed: lp.noiseSpeed,
              gravityWells: lp.gravityWells,
              damping: lp.damping,
              wind: lp.wind,
              kinemeRate: lp.kinemeRate,
            },
          });
        });
    };
    requestAnimationFrame(tick);
  });
}

function shrink(rgb, w, h, f) {
  const W = Math.floor(w / f);
  const H = Math.floor(h / f);
  const out = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      for (let ch = 0; ch < 3; ch++) {
        let sum = 0;
        for (let dy = 0; dy < f; dy++)
          for (let dx = 0; dx < f; dx++)
            sum += rgb[((y * f + dy) * w + x * f + dx) * 3 + ch];
        out[(y * W + x) * 3 + ch] = Math.round(sum / (f * f));
      }
  return { rgb: out, w: W, h: H };
}
const meanDelta = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
};
const sha = (b) => createHash("sha256").update(b).digest("hex");

async function runCase(browser, dist, c, label) {
  const srv = await serveStatic(path.resolve(dist), BASE_PATH);
  const { ctx, page, errors } = await openScenePage(browser, srv.url, {
    viewport: { width: 1440, height: 900 },
  });
  try {
    await loadAndStill(
      page,
      {
        id: `tl13-${c.name}`,
        layoutMode: c.layoutMode,
        paletteId: "praystation",
        seed: 2709429025,
        count: c.count,
        dishLife: false,
        dishFluid: false,
        evolve: false,
      },
      { settleMs: 5000, warmup: 60, frames: 10 },
    );
    for (const [id, v] of c.acts)
      await page.evaluate(([i, val]) => window.__KC_UI__.act(i, val), [id, v]);
    for (const [k, v] of c.store)
      await page.evaluate(
        ([key, val]) => window.__kcStore.getState().setLayoutParam(key, val),
        [k, v],
      );
    if (c.hover) {
      // the pointer over the stage is the attractor (hooks/useCanvasViewport.js, pointermove): hover a fixed point, as a
      // performer would, BEFORE the settle, so every frame grabbed is under the same pull
      const box = await page.evaluate(() => {
        const cs = [...document.querySelectorAll("canvas")].map((el) =>
          el.getBoundingClientRect(),
        );
        const r = cs.sort((a, b) => b.width * b.height - a.width * a.height)[0];
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      });
      await page.mouse.move(
        box.x + box.w * c.hover[0],
        box.y + box.h * c.hover[1],
      );
    }
    await page.evaluate(() => window.__kcStill(120)); // settle at the fast end
    const r = await page.evaluate(grabCaseInPage, GRABS);
    const frames = r.grabs.map((g) => {
      const rgb = gridToFrame(
        Buffer.from(g.b64, "base64"),
        g.width,
        g.height,
        g.cells,
      );
      if (!rgb)
        throw new Error(`${label} ${c.name}: frame ${g.at} did not invert`);
      return { want: g.want, at: g.at, width: g.width, height: g.height, rgb };
    });
    console.log(
      `[tl13] ${label} ${c.name}: ${JSON.stringify(r.params)} · grabbed ${frames.map((f) => f.at).join(",")}`,
    );
    return { frames, params: r.params, errors: errors.length };
  } finally {
    await ctx.close();
    await srv.close();
  }
}

/** A contact sheet: one row per build, SHEET_COLS frames each, at 1/SHEET_SCALE, 4 px white gutters. */
function buildSheet(rowsOfFrames) {
  const rows = rowsOfFrames.map((fr) =>
    SHEET_COLS.map((at) => fr.find((f) => f.at === at)).map((f) =>
      shrink(f.rgb, f.width, f.height, SHEET_SCALE),
    ),
  );
  const tw = rows[0][0].w;
  const th = rows[0][0].h;
  const G = 4;
  const W = SHEET_COLS.length * tw + (SHEET_COLS.length + 1) * G;
  const H = rows.length * th + (rows.length + 1) * G;
  const sheet = new Uint8Array(W * H * 3).fill(255);
  rows.forEach((row, ri) =>
    row.forEach((t, ci) => {
      for (let y = 0; y < th; y++)
        for (let x = 0; x < tw; x++)
          for (let ch = 0; ch < 3; ch++)
            sheet[
              ((G + ri * (th + G) + y) * W + G + ci * (tw + G) + x) * 3 + ch
            ] = t.rgb[(y * tw + x) * 3 + ch];
    }),
  );
  return encodePng(W, H, sheet);
}

/** Read back a PNG this script wrote (the rig's encoder: RGB, 8-bit, filter 0, one IDAT). */
function readOwnPng(file) {
  const b = readFileSync(file);
  let o = 8;
  let w = 0;
  let h = 0;
  const idat = [];
  while (o < b.length) {
    const len = b.readUInt32BE(o);
    const type = b.toString("ascii", o + 4, o + 8);
    const data = b.subarray(o + 8, o + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      if (data[8] !== 8 || data[9] !== 2)
        throw new Error(`${file}: not an 8-bit RGB PNG`);
    } else if (type === "IDAT") idat.push(data);
    o += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * 3;
  const rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    if (raw[y * (stride + 1)] !== 0)
      throw new Error(`${file}: row ${y} is not filter 0`);
    rgb.set(
      raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)),
      y * stride,
    );
  }
  return { width: w, height: h, rgb };
}

if (SHEETS_ONLY) {
  const json = JSON.parse(
    readFileSync(path.join(HERE, "capture.json"), "utf8"),
  );
  for (const c of CASES) {
    const rowsOfFrames = LABELS.map(([, label]) =>
      SHEET_COLS.map((at) => {
        const file = path.join(
          FULL,
          `${c.name}--${label}--f${String(at).padStart(3, "0")}.png`,
        );
        if (!existsSync(file)) throw new Error(`missing ${file}`);
        return { at, ...readOwnPng(file) };
      }),
    );
    const png = buildSheet(rowsOfFrames);
    const name = `${c.name}--contact-sheet.png`;
    writeFileSync(path.join(HERE, name), png);
    json.files[name] = sha(png).slice(0, 16);
  }
  writeFileSync(
    path.join(HERE, "capture.json"),
    JSON.stringify(json, null, 2) + "\n",
  );
  console.log("[tl13] contact sheets rebuilt from", FULL);
  process.exit(0);
}

const browser = await chromium.launch();
const runs = {};
try {
  for (const c of CASES) {
    runs[c.name] = {
      before: await runCase(browser, BEFORE, c, "before-v0-ceilings"),
      after: await runCase(browser, AFTER, c, "after-v1-ceilings"),
    };
  }
} finally {
  await browser.close();
}

mkdirSync(HERE, { recursive: true });
mkdirSync(FULL, { recursive: true });
const out = { cases: {}, files: {}, fullRes: {} };
for (const c of CASES) {
  out.cases[c.name] = {};
  for (const [key, label] of LABELS) {
    const r = runs[c.name][key];
    const fr = r.frames;
    const consec = fr.filter((f) => f.want < TRAIL);
    const deltas = [];
    for (let i = 1; i < consec.length; i++)
      deltas.push(
        Number(meanDelta(consec[i - 1].rgb, consec[i].rgb).toFixed(3)),
      );
    const meanStep = deltas.reduce((s, d) => s + d, 0) / (deltas.length || 1);
    for (const f of fr) {
      const png = encodePng(f.width, f.height, f.rgb);
      const name = `${c.name}--${label}--f${String(f.at).padStart(3, "0")}.png`;
      writeFileSync(path.join(FULL, name), png);
      out.fullRes[name] = sha(png);
    }
    // TRAIL: the mean of the consecutive frames (0–8), at half scale
    const { width: w, height: h } = consec[0];
    const acc = new Float64Array(w * h * 3);
    for (const f of consec)
      for (let i = 0; i < acc.length; i++) acc[i] += f.rgb[i];
    const trail = new Uint8Array(acc.length);
    for (let i = 0; i < acc.length; i++)
      trail[i] = Math.round(acc[i] / consec.length);
    const half = shrink(trail, w, h, 2);
    const tp = encodePng(half.w, half.h, half.rgb);
    const tname = `${c.name}--${label}--trail-f000-f008-half.png`;
    writeFileSync(path.join(HERE, tname), tp);
    out.files[tname] = sha(tp).slice(0, 16);
    out.cases[c.name][label] = {
      params: r.params,
      grabbedAt: fr.map((f) => f.at),
      consecutiveDeltas: deltas,
      meanDeltaPerFrame: Number(meanStep.toFixed(3)),
      pageErrors: r.errors,
    };
  }
  const b = out.cases[c.name]["before-v0-ceilings"].meanDeltaPerFrame;
  const a = out.cases[c.name]["after-v1-ceilings"].meanDeltaPerFrame;
  out.cases[c.name].afterOverBefore = Number((a / b).toFixed(3));
  const png = buildSheet(LABELS.map(([key]) => runs[c.name][key].frames));
  const name = `${c.name}--contact-sheet.png`;
  writeFileSync(path.join(HERE, name), png);
  out.files[name] = sha(png).slice(0, 16);
  console.log(
    `[tl13] ${c.name}: mean change per frame before ${b} · after ${a} · ratio ${out.cases[c.name].afterOverBefore}`,
  );
}
writeFileSync(
  path.join(HERE, "capture.json"),
  JSON.stringify(out, null, 2) + "\n",
);
console.log(
  `[tl13] wrote ${Object.keys(out.files).length} images + capture.json`,
);
