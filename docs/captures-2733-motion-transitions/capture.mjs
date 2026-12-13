// capture.mjs — teamLab TL1.2 (#2733) review captures: the live stage, before (v0) and after (v1).
//
//   node docs/captures-2733-motion-transitions/capture.mjs <v0-dist> <v1-dist> [<full-res-dir>]
//
// Committed here (kept small, like every docs/captures-* folder): one contact sheet per case (every grabbed frame,
// quarter scale; top row before/v0, bottom row after/v1) and, per case and build, the mid-transition frame at half
// scale. Every grabbed frame is also written at full resolution to <full-res-dir> (default: the system temp folder),
// and capture.json records each full-resolution frame's sha256, so the committed images trace to them.
//
// <v0-dist> is a build of main before TL1.2 (LIVE_MOTION_LAW 0: today's instrument); <v1-dist> is this branch's
// build (LIVE_MOTION_LAW 1). Both run the SAME script through the SAME machinery the #2781 capture rig uses
// (tools/gl-inspector/bench/lib: the static server, the factory boot with the governor off, the pinned recipe applied
// through the agent-UI bridge, the fixed-step still). Every image is the app's PRESENTED FRAME read through its own
// presented-frame path (window.__kcPresentedGrid at one cell per pixel — never a canvas scrape), in headless Chromium
// with software GL. Nothing here renders the resolver on its own: these are the running instrument's frames.
//
// One still per case. window.__kcStill resets the loop clock when it starts, so a case never spans two stills: each
// case starts one fixed-step still long enough to land, fires its presses from inside the page at exact presented-
// frame offsets, and grabs the presented frame at the listed offsets. The still is fixed-step (one 1/60 s step per
// presented frame, whatever the wall clock does), so grabbing cannot change what is on stage.
//
// The three cases (all presses are the app's own bridge controls; the MIX write is the store setter the
// SET_PALETTE_MIX action calls):
//   1 shuffle   BEAT 300 → NEW SEED (directors.new-seed; Math.random pinned for that one press so both builds draw
//               the same seed). v0: BEAT 300 writes MIX 0, so the re-roll cuts. v1: MIX floors at 0.75 s.
//   2 mix-floor BEAT 300 → MIRROR x (build.mirror; mirror rides the morph signature, #564). Same MIX as case 1: v0
//               cuts, v1 dissolves 0.75 s. (A layout CHIP is the wrong probe: chips ride the voice-MIX road, a fixed
//               2 s blend — layoutSlice openParamsMix — so they dissolve under either law and never meet the floor.)
//   3 squeeze   BEAT 120, MIX set to 0 → four NEW SEED presses 6 frames apart. v0: every press cuts. v1: MIX floors at
//               0.75 s, the mash squeezes it (×0.65, ×0.5 relative floor = 0.375 s) and the law's one-beat floor
//               (0.5 s at 120 BPM) binds: the last press lands 0.5 s (30 frames) after it.
import { createRequire } from "node:module";
import { writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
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
const appRequire = createRequire(path.join(ROOT, "app/package.json"));
const { chromium } = appRequire("playwright");

const BASE_PATH = "/Kinetic_Curator/";
const [V0_DIST, V1_DIST, FULL_ARG] = process.argv.slice(2);
const FULL = path.resolve(FULL_ARG || path.join((await import("node:os")).tmpdir(), "tl12-full"));
if (!V0_DIST || !V1_DIST) {
  console.error("usage: node capture.mjs <v0-dist> <v1-dist>");
  process.exit(2);
}

// A pinned factory-like scene: fibonacci, praystation, a fixed seed, no dish forces, Evolve off.
const RECIPE = Object.freeze({
  id: "tl12-transitions",
  layoutMode: "fibonacci",
  paletteId: "praystation",
  seed: 2709429025,
  count: 160,
  dishLife: false,
  dishFluid: false,
  evolve: false,
});

const CASES = [
  {
    name: "shuffle",
    bpm: 300,
    mix: null,
    total: 90,
    presses: [{ at: 0, id: "directors.new-seed", pinRandom: 0.3141592 }],
    grabs: [0, 1, 6, 12, 24, 36, 48, 60],
    mid: 24,
  },
  {
    name: "mix-floor",
    bpm: 300,
    mix: null,
    total: 90,
    presses: [{ at: 0, id: "build.mirror", value: "x" }],
    grabs: [0, 1, 6, 12, 24, 36, 48, 60],
    mid: 24,
  },
  {
    name: "squeeze",
    bpm: 120,
    mix: 0,
    total: 120,
    presses: [
      { at: 0, id: "directors.new-seed", pinRandom: 0.11 },
      { at: 6, id: "directors.new-seed", pinRandom: 0.22 },
      { at: 12, id: "directors.new-seed", pinRandom: 0.33 },
      { at: 18, id: "directors.new-seed", pinRandom: 0.44 },
    ],
    // offsets from the FIRST press; the last press is at 18, so 18 + 30 = 48 is one beat after it at 120 BPM
    grabs: [0, 1, 7, 13, 19, 30, 40, 48, 60],
    mid: 30,
  },
];

/** Page-side: run one case inside one fixed-step still; returns grabs as base64 one-cell-per-pixel grids. */
function runCaseInPage(c) {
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
  const press = (p) => {
    const real = Math.random;
    if (p.pinRandom !== undefined) Math.random = () => p.pinRandom;
    try {
      return window.__KC_UI__.act(p.id, p.value, p.param);
    } finally {
      Math.random = real;
    }
  };
  return new Promise((resolve) => {
    const n0 = probe().n;
    const grabs = [];
    const fired = [];
    const want = [...c.grabs];
    const presses = [...c.presses];
    // offset 0: the frame on screen before anything is pressed
    if (want[0] === 0) {
      grabs.push({ want: 0, at: 0, ...grabFull() });
      want.shift();
    }
    let done = false;
    const stillDone = window.__kcStill(c.total).then(() => {
      done = true;
    });
    const fire = (k) => {
      while (presses.length && presses[0].at <= k) {
        const p = presses.shift();
        const r = press(p);
        fired.push({
          id: p.id,
          value: p.value ?? null,
          at: p.at,
          firedAt: k,
          ok: !!(r && r.ok !== false),
        });
      }
    };
    fire(0); // presses at 0 land on the still's first frame
    const tick = () => {
      const k = probe().n - n0;
      fire(k);
      while (want.length && k >= want[0])
        grabs.push({ want: want.shift(), at: k, ...grabFull() });
      if (want.length && !done) requestAnimationFrame(tick);
      else
        stillDone.then(() => {
          const s = window.__kcStore.getState();
          resolve({
            grabs,
            fired,
            mixSeconds: s.paletteMixSeconds,
            beatBpm: s.beatBpm,
          });
        });
    };
    requestAnimationFrame(tick);
  });
}

/** Box-downsample an RGB frame by `f`. */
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

/** Mean absolute per-channel difference between two equal-size RGB frames, 0–255. */
function meanDelta(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
}

const sha = (b) => createHash("sha256").update(b).digest("hex").slice(0, 16);

async function runBuild(browser, dist, label) {
  const srv = await serveStatic(path.resolve(dist), BASE_PATH);
  const { ctx, page, errors } = await openScenePage(browser, srv.url, {
    viewport: { width: 1440, height: 900 },
  });
  try {
    await loadAndStill(page, RECIPE, {
      settleMs: 5000,
      warmup: 300,
      frames: 30,
    });
    const results = {};
    for (const c of CASES) {
      await page.evaluate(
        (bpm) => window.__KC_UI__.act("topbar.beat-exact", bpm),
        c.bpm,
      );
      if (c.mix !== null)
        await page.evaluate(
          (m) => window.__kcStore.getState().setPaletteMixSeconds(m),
          c.mix,
        );
      await page.evaluate(() => window.__kcStill(30)); // settle under the new tempo (no transition is triggered)
      const r = await page.evaluate(runCaseInPage, c);
      const frames = r.grabs.map((g) => {
        const rgb = gridToFrame(
          Buffer.from(g.b64, "base64"),
          g.width,
          g.height,
          g.cells,
        );
        if (!rgb)
          throw new Error(
            `${label} ${c.name}: frame at ${g.at} did not invert`,
          );
        return {
          want: g.want,
          at: g.at,
          n: g.n,
          width: g.width,
          height: g.height,
          rgb,
        };
      });
      results[c.name] = { ...r, frames };
      console.log(
        `[tl12] ${label} ${c.name}: MIX ${r.mixSeconds} s @ ${r.beatBpm} BPM · grabbed ${frames.map((f) => f.at).join(",")} · fired ${r.fired.map((f) => `${f.id}@${f.firedAt}`).join(" ")}`,
      );
    }
    return { results, errors };
  } finally {
    await ctx.close();
    await srv.close();
  }
}

const browser = await chromium.launch();
const out = { recipe: RECIPE, cases: {}, files: {} };
const runs = {};
try {
  runs.v0 = await runBuild(browser, V0_DIST, "before-v0");
  runs.v1 = await runBuild(browser, V1_DIST, "after-v1");
} finally {
  await browser.close();
}

mkdirSync(HERE, { recursive: true });
mkdirSync(FULL, { recursive: true });
out.fullResDir = "outside the repo (see header): sha256 of each full-resolution frame below";
out.fullRes = {};
for (const c of CASES) {
  const sheetRows = [];
  out.cases[c.name] = {};
  for (const [law, label] of [
    ["v0", "before-v0"],
    ["v1", "after-v1"],
  ]) {
    const r = runs[law].results[c.name];
    const deltas = [];
    const row = [];
    r.frames.forEach((f, i) => {
      const png = encodePng(f.width, f.height, f.rgb);
      const name = `${c.name}--${label}--f${String(f.at).padStart(3, "0")}.png`;
      writeFileSync(path.join(FULL, name), png);
      out.fullRes[name] = createHash("sha256").update(png).digest("hex");
      if (f.want === c.mid) {
        const half = shrink(f.rgb, f.width, f.height, 2);
        const hp = encodePng(half.w, half.h, half.rgb);
        const hname = `${c.name}--${label}--mid-f${String(f.at).padStart(3, "0")}-half.png`;
        writeFileSync(path.join(HERE, hname), hp);
        out.files[hname] = sha(hp);
      }
      if (i > 0)
        deltas.push(Number(meanDelta(r.frames[i - 1].rgb, f.rgb).toFixed(2)));
      row.push(shrink(f.rgb, f.width, f.height, 4));
    });
    sheetRows.push(row);
    out.cases[c.name][label] = {
      mixSeconds: r.mixSeconds,
      beatBpm: r.beatBpm,
      fired: r.fired,
      grabbedAt: r.frames.map((f) => f.at),
      meanDeltaBetweenGrabs: deltas,
      pageErrors: runs[law].errors.length,
    };
  }
  // contact sheet: row 1 before (v0), row 2 after (v1); columns are the grabbed offsets, left to right; 4 px gutter
  const cols = Math.max(...sheetRows.map((r) => r.length));
  const tw = sheetRows[0][0].w;
  const th = sheetRows[0][0].h;
  const G = 4;
  const W = cols * tw + (cols + 1) * G;
  const H = 2 * th + 3 * G;
  const sheet = new Uint8Array(W * H * 3).fill(255);
  sheetRows.forEach((row, ri) =>
    row.forEach((t, ci) => {
      for (let y = 0; y < th; y++)
        for (let x = 0; x < tw; x++)
          for (let ch = 0; ch < 3; ch++)
            sheet[
              ((G + ri * (th + G) + y) * W + G + ci * (tw + G) + x) * 3 + ch
            ] = t.rgb[(y * tw + x) * 3 + ch];
    }),
  );
  const png = encodePng(W, H, sheet);
  const name = `${c.name}--contact-sheet.png`;
  writeFileSync(path.join(HERE, name), png);
  out.files[name] = sha(png);
}
writeFileSync(
  path.join(HERE, "capture.json"),
  JSON.stringify(out, null, 2) + "\n",
);
console.log(
  `[tl12] wrote ${Object.keys(out.files).length} images + capture.json to ${path.relative(ROOT, HERE)}`,
);
