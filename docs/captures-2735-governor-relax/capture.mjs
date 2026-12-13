// capture.mjs — teamLab TL1.4 (#2735) review captures: the live stage when the Governor's cut 6 fires, freeze vs relax.
//
//   node docs/captures-2735-governor-relax/capture.mjs <before-dist> <after-dist> [<full-res-dir>]
//
// <before-dist> is a build of agent2/2734-motion-ceilings (TL1.3, 604cfe4): cut 6 FREEZES the stage (the slowRender
// frame: the clock held, static layouts pinned to their seed pose). <after-dist> is
// this branch's build: the same live law (v1), cut 6 now RELAXES. So the only difference between the two builds is the
// relax. Same machinery as the #2781 capture rig (tools/gl-inspector/bench/lib): static server, factory boot with the
// governor off, the pinned recipe through the agent-UI bridge, the fixed-step still. Every image is the app's PRESENTED
// FRAME (window.__kcPresentedGrid), headless Chromium, software GL — the running instrument, not a resolver render.
//
// The cut is fired the way the governor fires it — the store's setSlowRender(true, 'cut6') — after a 120-frame settle,
// and cleared the way the governor clears it, setSlowRender(false). The still clock is a fixed 1/60 step, so the BEAT is
// the store's (120 BPM: relaxBeats 2 = 60 ticks). Per scene:
//   CUT     152 presented frames after the cut. The change between consecutive frames (the mean per-channel difference
//           of a 1-cell-per-6-pixel grid, measured in the page, every frame) is the motion-energy series; full frames
//           are grabbed at ticks 0, 30, 60, 90, 120, 150
//   CLEAR   then the cut is cleared and 90 more frames: the recovery series
// Committed: a contact sheet per scene (ticks 0, 30, 60, 90, 120; top row before, bottom row after), a CHANGE image
// (|frame 150 − frame 0| × 4: what moved while cut 6 held — black for a freeze), and capture.json (the two series,
// per-window means, sha256 of every full frame, kept outside the repo).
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
const [BEFORE, AFTER, FULL_ARG] = process.argv.slice(2);
if (!BEFORE || !AFTER) {
  console.error(
    "usage: node capture.mjs <before-dist> <after-dist> [<full-res-dir>]",
  );
  process.exit(2);
}
const FULL = path.resolve(FULL_ARG || path.join(os.tmpdir(), "tl14-full"));
const ALL_CASES = [
  { name: "swarm", layoutMode: "swarm", count: 400, acts: [], store: [] },
  { name: "moth", layoutMode: "hype", count: 400, acts: [], store: [], hover: [0.35, 0.45] },
  { name: "fibonacci-kineme", layoutMode: "fibonacci", count: 160, acts: [], store: [["kinemeRate", 2]] },
];
const CASES = process.env.ONLY ? ALL_CASES.filter((c) => process.env.ONLY.split(",").includes(c.name)) : ALL_CASES;
const GRABS = [0, 30, 60, 90, 120, 150];
const CUT_TICKS = 152;
const CLEAR_TICKS = 90;
const SHEET_COLS = [0, 30, 60, 90, 120];
const SHEET_SCALE = 5;
const LABELS = [
  ["before", "before-freeze"],
  ["after", "after-relax"],
];

async function runPhases(args) {
  const { grabs, cutTicks, clearTicks } = args;
  const store = window.__kcStore;
  const raf = () => new Promise((r) => requestAnimationFrame(r));
  const grabFull = () => {
    const p = window.__kcPresentedGrid(1);
    const cells = Math.max(p.width, p.height);
    const full = window.__kcPresentedGrid(cells);
    const bytes = new Uint8Array(full.grid.length);
    for (let i = 0; i < full.grid.length; i++)
      bytes[i] = Math.max(0, Math.min(255, Math.round(full.grid[i])));
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000)
      s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return { width: full.width, height: full.height, n: full.n, cells, b64: btoa(s) };
  };
  // the motion-energy probe: a coarse grid (1 cell per ~6 px), the mean absolute change between consecutive presents
  const coarse = () => {
    const p = window.__kcPresentedGrid(1);
    return window.__kcPresentedGrid(Math.max(8, Math.round(Math.max(p.width, p.height) / 6)));
  };
  const phase = async (ticks, wantGrabs) => {
    const series = [];
    const out = [];
    let rafs = 0;
    let prev = null;
    let lastN = window.__kcPresentedGrid(1).n;
    const n0 = lastN;
    let done = false;
    const still = window.__kcStill(ticks + 1).then(() => {
      done = true;
    });
    const want = [...wantGrabs];
    // wait for the first present of the phase, then read every present
    while (!done && series.length < ticks) {
      await raf();
      rafs += 1;
      const g = coarse();
      if (g.n === lastN) continue;
      for (; lastN < g.n && series.length < ticks; lastN++) {
        // (a raf can see more than one present; each present beyond the first is recorded as the same grid)
        if (prev) {
          let s = 0;
          for (let i = 0; i < g.grid.length; i++) s += Math.abs(g.grid[i] - prev[i]);
          series.push(Number((s / g.grid.length).toFixed(4)));
        } else series.push(0);
      }
      prev = Float32Array.from(g.grid);
      const k = g.n - n0;
      while (want.length && k >= want[0]) out.push({ want: want.shift(), at: k, ...grabFull() });
    }
    await still;
    return { series, grabs: out, rafs };
  };
  // settle was done by the caller; fire cut 6 the way the governor does (hooks/usePerformanceGovernor.js)
  // With the governor disarmed the hook's restore table clears a cut 6 at once ("healthy covers !governorArmed"), so the
  // cut would not stand: this harness plays a governor that never recovers — it re-asserts the cut, synchronously, the
  // moment anything clears it (a store subscription, so the loop never reads a cleared frame) — until the CLEAR phase.
  let hold = true;
  const unsub = store.subscribe((st) => {
    if (hold && !st.slowRender) store.setState({ slowRender: true, slowRenderSource: "cut6" });
  });
  store.getState().setSlowRender(true, "cut6");
  const cut = await phase(cutTicks, grabs);
  const slow = { render: store.getState().slowRender, source: store.getState().slowRenderSource, beatBpm: store.getState().beatBpm };
  hold = false;
  unsub();
  store.getState().setSlowRender(false);
  const clear = await phase(clearTicks, []);
  return { cut, clear, slow };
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
        id: `tl14-${c.name}`,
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
    const r = await page.evaluate(runPhases, { grabs: GRABS, cutTicks: CUT_TICKS, clearTicks: CLEAR_TICKS });
    const frames = r.cut.grabs.map((g) => {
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
      `[tl14] ${label} ${c.name}: cut→${JSON.stringify(r.slow)} · grabbed ${frames.map((f) => f.at).join(",")} · series ${r.cut.series.length}+${r.clear.series.length}`,
    );
    return { frames, cut: r.cut.series, clear: r.clear.series, cutRafs: r.cut.rafs, clearRafs: r.clear.rafs, slow: r.slow, errors: errors.length };
  } finally {
    await ctx.close();
    await srv.close();
  }
}

/** A contact sheet: one row per build, SHEET_COLS frames each, at 1/SHEET_SCALE, 4 px white gutters. */
function buildSheet(rowsOfFrames) {
  const rows = rowsOfFrames.map((fr) =>
    SHEET_COLS.map((w) => fr.find((f) => f.want === w)).map((f) =>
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

const mean = (a) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const window_ = (a, i, j) => Number(mean(a.slice(i, j)).toFixed(4));
function changeImage(first, last) {
  const w = first.width;
  const h = first.height;
  const d = new Uint8Array(first.rgb.length);
  for (let i = 0; i < d.length; i++) d[i] = Math.min(255, Math.abs(first.rgb[i] - last.rgb[i]) * 4);
  const half = shrink(d, w, h, 2);
  return encodePng(half.w, half.h, half.rgb);
}

const browser = await chromium.launch();
const runs = {};
try {
  for (const c of CASES) {
    runs[c.name] = {
      before: await runCase(browser, BEFORE, c, "before-freeze"),
      after: await runCase(browser, AFTER, c, "after-relax"),
    };
    mkdirSync(FULL, { recursive: true });
    writeFileSync(
      path.join(FULL, `${c.name}--series.json`),
      JSON.stringify(Object.fromEntries(Object.entries(runs[c.name]).map(([k, r]) => [k, { cut: r.cut, clear: r.clear, cutRafs: r.cutRafs, clearRafs: r.clearRafs, slow: r.slow }]))),
    );
  }
} finally {
  await browser.close();
}

mkdirSync(HERE, { recursive: true });
mkdirSync(FULL, { recursive: true });
const out = { cases: {}, files: {}, fullRes: {}, note: "series are per PRESENTED frame (the still clock counts presents; a relaxed held tick presents nothing); cutRafs is the loop ticks the cut phase took, so presentsPerLoopTickInCut and changePerLoopTickInCut put the series on the loop clock. The ease/floor/recovery windows are in presents." };
for (const c of CASES) {
  out.cases[c.name] = {};
  for (const [key, label] of LABELS) {
    const r = runs[c.name][key];
    for (const f of r.frames) {
      const png = encodePng(f.width, f.height, f.rgb);
      const name = `${c.name}--${label}--f${String(f.at).padStart(3, "0")}.png`;
      writeFileSync(path.join(FULL, name), png);
      out.fullRes[name] = sha(png);
    }
    const first = r.frames.find((f) => f.want === 0);
    const last = r.frames.find((f) => f.want === 150);
    const cp = changeImage(first, last);
    const cname = `${c.name}--${label}--change-f000-f150-half.png`;
    writeFileSync(path.join(HERE, cname), cp);
    out.files[cname] = sha(cp).slice(0, 16);
    out.cases[c.name][label] = {
      slowAfterRun: r.slow,
      grabbedAt: r.frames.map((f) => f.at),
      meanChange: {
        easeTicks0to59: window_(r.cut, 0, 60),
        floorTicks90to151: window_(r.cut, 90, 152),
        recoveryTicks0to59: window_(r.clear, 0, 60),
        recoveryTicks60to89: window_(r.clear, 60, 90),
      },
      framesWithNoChangeInCut: r.cut.filter((x) => x === 0).length,
      framesWithNoChangeFloor: r.cut.slice(90).filter((x) => x === 0).length,
      longestUnchangedRunFloor: (() => {
        let run = 0, best = 0;
        for (const x of r.cut.slice(90)) { run = x === 0 ? run + 1 : 0; best = Math.max(best, run); }
        return best;
      })(),
      cutRafs: r.cutRafs,
      clearRafs: r.clearRafs,
      presentsPerLoopTickInCut: Number((r.cut.length / r.cutRafs).toFixed(3)),
      changePerLoopTickInCut: Number((r.cut.reduce((a, b) => a + b, 0) / r.cutRafs).toFixed(3)),
      changePerPresentInCut: Number(mean(r.cut.slice(1)).toFixed(3)),
      changePerPresentFloor: window_(r.cut, Math.floor(r.cut.length * 0.6), r.cut.length),
      cutSeries: r.cut,
      clearSeries: r.clear,
      pageErrors: r.errors,
    };
  }
  const png = buildSheet(LABELS.map(([key]) => runs[c.name][key].frames));
  const name = `${c.name}--contact-sheet.png`;
  writeFileSync(path.join(HERE, name), png);
  out.files[name] = sha(png).slice(0, 16);
  const b = out.cases[c.name]["before-freeze"].meanChange;
  const a = out.cases[c.name]["after-relax"].meanChange;
  console.log(`[tl14] ${c.name}: floor before ${b.floorTicks90to151} after ${a.floorTicks90to151} · ease before ${b.easeTicks0to59} after ${a.easeTicks0to59} · recovery after ${a.recoveryTicks0to59}`);
}
writeFileSync(path.join(HERE, "capture.json"), JSON.stringify(out, null, 2) + "\n");
console.log(`[tl14] wrote ${Object.keys(out.files).length} images + capture.json`);
