// capture.mjs — OV2 (#2771) review captures: the Neo-Brutalism proof build, before (alpha)
// and after (overprint), plus the shipped NEO BRUTALISM Look as the picker deals it.
//
//   node docs/captures-2771-arming-look/capture.mjs <dist> [<full-res-dir>] [<part>]
//
// <dist> is a build of this branch (app/dist). <part> is before | after | look | sheet | all
// (default all). Each frame is grabbed in its own browser context, and each part merges its
// record into capture.json, so the parts can run as separate invocations on a slow machine:
// the overprint draw costs one scratch render + one fullscreen composite PER MARK (OV1), and
// in software GL a long still of it takes many minutes — so the still is 45 frames for every
// state (the deal is a grid poster, formed from the first frame; both states run the SAME
// still, so the comparison stays controlled). One build serves all three frames:
// OV1 (#2770) already shipped the overlapMode param and the multiply draw; OV2 only arms a
// Look, so before/after is the same instrument with the one param off vs on.
//
// The proof build is the trend experiment's final Neo-Brutalism build, taken verbatim from
// docs/research/trend-experiment-2408/recipes.txt (§07, kc-r/3 payload, seed 240827) and booted
// through the app's own recipe door (#r=), the same door the trend experiment used:
//   BEFORE — the recipe exactly as recorded (no overlapMode: marks alpha-composite).
//   AFTER  — a fresh boot of the same recipe with setLayoutParam('overlapMode', 'overprint')
//            applied through the store before the still — the very key the NEO BRUTALISM
//            Look's params carry. Both states run the same fixed-step still (__kcStill
//            rewinds the loop clock) for the same frame count, so both frames sit at the
//            same loop-clock position on the same seeded deal; the only difference is how
//            the content layer's marks composite.
//   LOOK   — a fresh factory boot with the shipped Look applied through the agent-UI bridge
//            (topbar.look-preset, the Looks menu's own path): TRANSIT as it ships, the pool
//            the Look's categories/styles deal. This is what picking NEO BRUTALISM gives you.
//
// Every image is the app's PRESENTED FRAME read through its own presented-frame path
// (window.__kcPresentedGrid at one cell per pixel — never a canvas scrape), in headless
// Chromium with software GL, via the same bench machinery as docs/captures-2733-* (#2781 rig).
// Committed here: the three frames at half scale and one contact sheet (quarter scale,
// rows: before / after / look). Full-resolution frames go to <full-res-dir> (default: the
// system temp folder) alongside a raw-RGB sidecar per frame (the sheet part composes from
// the sidecars when it runs as its own invocation); capture.json records each full frame's
// sha256, the store readback behind each frame, the before→after mean delta, and page errors.
import { createRequire } from "node:module";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const GL = path.join(ROOT, "tools/gl-inspector");
const { serveStatic } = await import(path.join(GL, "bench/lib/serve.mjs"));
const { presentedFrame } = await import(path.join(GL, "bench/lib/scenePage.mjs"));
const { encodePng } = await import(path.join(GL, "rig/lib/rig.mjs"));
const appRequire = createRequire(path.join(ROOT, "app/package.json"));
const { chromium } = appRequire("playwright");

const BASE_PATH = "/Kinetic_Curator/";
const [DIST, FULL_ARG, PART = "all"] = process.argv.slice(2);
const FULL = path.resolve(FULL_ARG || path.join((await import("node:os")).tmpdir(), "ov2-full"));
if (!DIST || !["before", "after", "look", "sheet", "all"].includes(PART)) {
  console.error("usage: node capture.mjs <dist> [<full-res-dir>] [before|after|look|sheet|all]");
  process.exit(2);
}

// The trend experiment's final Neo-Brutalism build, verbatim from recipes.txt §07.
const recipes = readFileSync(path.join(ROOT, "docs/research/trend-experiment-2408/recipes.txt"), "utf8");
const s07 = recipes.indexOf("### 07-neo-brutalism");
const payloadLine = recipes
  .slice(s07)
  .split("\n")
  .find((l) => l.startsWith("#r=kc-r/3."));
if (!payloadLine) throw new Error("recipes.txt §07 payload not found");
const PAYLOAD = payloadLine.slice("#r=".length);

const WARMUP = Number(process.env.KC_OV2_WARMUP || 45); // fixed-step frames before the grab (the still rewinds the clock)
const VIEWPORT = { width: 896, height: 672 }; // 4:3, the proof's own ratio; modest pixels for software GL

// capture.json accumulates across part invocations.
const JSON_PATH = path.join(HERE, "capture.json");
const out = existsSync(JSON_PATH)
  ? JSON.parse(readFileSync(JSON_PATH, "utf8"))
  : {
      recipe: "docs/research/trend-experiment-2408/recipes.txt §07 (final build v3), booted via #r=",
      warmupFrames: WARMUP,
      frames: {},
      files: {},
    };
const saveJson = () => writeFileSync(JSON_PATH, JSON.stringify(out, null, 2) + "\n");

const readback = (page) =>
  page.evaluate(() => {
    const s = window.__kcStore.getState();
    return {
      seed: s.seed >>> 0,
      paletteId: s.paletteId,
      paletteOverrides: s.paletteOverrides ?? null,
      composition: s.layoutParams?.composition ?? null,
      mode: s.layoutParams?.mode ?? null,
      overlapMode: s.layoutParams?.overlapMode ?? null,
      count: s.layoutParams?.count ?? null,
      castEnabled: s.enabledAssets ? Object.keys(s.enabledAssets).filter((k) => s.enabledAssets[k]).length : null,
    };
  });

/** Box-downsample an RGB frame by `f` (the TL1.2 sheets' helper, same arithmetic). */
function shrink(rgb, w, h, f) {
  const W = Math.floor(w / f);
  const H = Math.floor(h / f);
  const o = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      for (let ch = 0; ch < 3; ch++) {
        let sum = 0;
        for (let dy = 0; dy < f; dy++)
          for (let dx = 0; dx < f; dx++) sum += rgb[((y * f + dy) * w + x * f + dx) * 3 + ch];
        o[(y * W + x) * 3 + ch] = Math.round(sum / (f * f));
      }
  return { rgb: o, w: W, h: H };
}

/** Mean absolute per-channel difference between two equal-size RGB frames, 0–255. */
function meanDelta(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / a.length;
}

const sha = (b) => createHash("sha256").update(b).digest("hex");
mkdirSync(FULL, { recursive: true });

const kept = {}; // label → presented frame (same-invocation sheet composition)
async function grab(page, label) {
  await page.evaluate((n) => window.__kcStill(n), WARMUP);
  const f = await presentedFrame(page);
  if (!f) throw new Error(`${label}: no presented frame`);
  kept[label] = f;
  const png = encodePng(f.width, f.height, f.rgb);
  const name = `neo-brutalism--${label}--full.png`;
  writeFileSync(path.join(FULL, name), png);
  writeFileSync(path.join(FULL, `neo-brutalism--${label}.rgb`), Buffer.from(f.rgb.buffer, f.rgb.byteOffset, f.rgb.byteLength));
  const half = shrink(f.rgb, f.width, f.height, 2);
  const hp = encodePng(half.w, half.h, half.rgb);
  const hname = `neo-brutalism--${label}--half.png`;
  writeFileSync(path.join(HERE, hname), hp);
  out.files[hname] = sha(hp).slice(0, 16);
  out.frames[label] = { fullRes: name, sha256: sha(png), width: f.width, height: f.height, n: f.n };
  console.log(`[ov2] ${label}: ${f.width}x${f.height} presented frame n=${f.n}`);
  return f;
}

async function bootRecipe(browser, srv) {
  const ctx = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String((e && e.message) || e)));
  page.on("crash", () => errors.push("PAGE CRASHED"));
  await page.addInitScript(() => {
    window.__KC_EXPOSE_STORE = true;
    window.__KC_GOVERNOR_OFF = true;
    try {
      localStorage.setItem("kc:first-run-seen", "1");
    } catch {
      /* ignore */
    }
  });
  await page.goto(`${srv.url}#r=${PAYLOAD}`);
  await page.waitForFunction(() => !!window.__KC_UI__ && !!window.__kcStill && !!window.__kcStore, null, {
    timeout: 90_000,
  });
  await page.locator(".app").waitFor({ state: "visible", timeout: 60_000 });
  await page.waitForTimeout(3000); // the recipe lands (the still below rewinds the clock anyway)
  return { ctx, page, errors };
}

async function partProof(browser, srv, arm) {
  const label = arm ? "after-overprint" : "before-alpha";
  const { ctx, page, errors } = await bootRecipe(browser, srv);
  try {
    if (arm) await page.evaluate(() => window.__kcStore.getState().setLayoutParam("overlapMode", "overprint"));
    await grab(page, label);
    out.frames[label].readback = await readback(page);
    out.frames[label].pageErrors = errors.length;
    saveJson();
  } finally {
    await ctx.close().catch(() => {});
  }
}

async function partLook(browser, srv) {
  // The Look's standing state, assembled through the store's own DIRECT setters.
  // Why not the menu chip: picking a Look rides the voice-MIX morph (applyPreset opens a
  // timed blend that commits at its end — the TL1.2 captures hit the same wall: "chips
  // never meet a floor"), and in a headless software-GL page the morph does not commit
  // inside a capture's budget (three attempts, Dec 13). So this frame sets the morph's
  // exact END state directly, axis by axis, with the same values the picker ends on:
  //   layout  — setLayoutParam for every key of the Look's params, plus its composition id
  //             (the merged target applyPreset's mix commits);
  //   palette — setPaletteId('transit'), the paired-palette chip's own setter (it also
  //             clears overrides, so TRANSIT stands as it ships);
  //   seed    — setSeed(240827), the proof's seed.
  // The cast is NOT touched: by the instrument's own law (#284/#555) a preset is
  // layout-only — palette and shapes stay on their own chip axes — so the frame keeps
  // the proof boot's cast (the trend build's 47 geometric marks) and changes exactly
  // what picking the Look changes, plus its declared palette pairing. (An earlier cut
  // of this script also swapped the cast to a roll-dealt pool; that is a KINETIC roll's
  // deal, not the picker's, and the frame has been re-grabbed without it.)
  // The page boots through the recipe door (a reliable headless boot); the readback in
  // capture.json records what actually stood when the frame was grabbed.
  const { COMPOSITION_PRESETS } = await import(path.join(ROOT, "app/src/data/presets.js"));
  const preset = COMPOSITION_PRESETS.find((p) => p.id === "neo-brutalism");
  if (!preset) throw new Error("neo-brutalism preset not found in this build");
  out.lookDoor = "store direct setters (setSeed/setPaletteId/setLayoutParam) — the MIX morph's end state, set directly; cast untouched (presets are layout-only)";
  delete out.lookPool;
  delete out.lookAct;
  delete out.lookShelfAct;
  saveJson();

  const { ctx, page, errors } = await bootRecipe(browser, srv);
  try {
    await page.evaluate(
      (cfg) => {
        const s = window.__kcStore.getState();
        s.setSeed(cfg.seed);
        s.setPaletteId(cfg.paletteId);
        for (const [k, v] of Object.entries(cfg.params)) s.setLayoutParam(k, v);
        s.setLayoutParam("composition", cfg.composition);
      },
      { seed: 240827, paletteId: preset.paletteId, params: preset.params, composition: "neo-brutalism" },
    );
    await page.waitForTimeout(1000);
    await grab(page, "look");
    out.frames.look.readback = await readback(page);
    out.frames.look.pageErrors = errors.length;
    saveJson();
  } finally {
    await ctx.close().catch(() => {});
  }
}

function partSheet() {
  const tiles = ["before-alpha", "after-overprint", "look"].map((label) => {
    if (kept[label]) {
      const f = kept[label];
      return shrink(f.rgb, f.width, f.height, 4);
    }
    const meta = out.frames[label];
    if (!meta) throw new Error(`sheet: frame ${label} not captured yet`);
    const raw = readFileSync(path.join(FULL, `neo-brutalism--${label}.rgb`));
    return shrink(new Uint8Array(raw), meta.width, meta.height, 4);
  });
  const tw = tiles[0].w;
  const th = tiles[0].h;
  const G = 4;
  const W = tw + 2 * G;
  const H = 3 * th + 4 * G;
  const sheet = new Uint8Array(W * H * 3).fill(255);
  tiles.forEach((t, ri) => {
    for (let y = 0; y < th; y++)
      for (let x = 0; x < tw; x++)
        for (let ch = 0; ch < 3; ch++)
          sheet[((G + ri * (th + G) + y) * W + G + x) * 3 + ch] = t.rgb[(y * tw + x) * 3 + ch];
  });
  const png = encodePng(W, H, sheet);
  writeFileSync(path.join(HERE, "neo-brutalism--contact-sheet.png"), png);
  out.files["neo-brutalism--contact-sheet.png"] = sha(png).slice(0, 16);
  if (kept["before-alpha"] && kept["after-overprint"])
    out.meanDeltaBeforeAfter = Number(meanDelta(kept["before-alpha"].rgb, kept["after-overprint"].rgb).toFixed(2));
  else if (out.frames["before-alpha"] && out.frames["after-overprint"]) {
    const a = new Uint8Array(readFileSync(path.join(FULL, "neo-brutalism--before-alpha.rgb")));
    const b = new Uint8Array(readFileSync(path.join(FULL, "neo-brutalism--after-overprint.rgb")));
    if (a.length === b.length) out.meanDeltaBeforeAfter = Number(meanDelta(a, b).toFixed(2));
  }
  saveJson();
  console.log("[ov2] contact sheet written");
}

if (PART === "sheet") {
  partSheet();
} else {
  const browser = await chromium.launch();
  const srv = await serveStatic(path.resolve(DIST), BASE_PATH);
  try {
    if (PART === "before" || PART === "all") await partProof(browser, srv, false);
    if (PART === "after" || PART === "all") await partProof(browser, srv, true);
    if (PART === "look" || PART === "all") await partLook(browser, srv);
  } finally {
    await srv.close();
    await browser.close();
  }
  if (PART === "all") partSheet();
}
out.fullResDir = "outside the repo (see header): sha256 of each full-resolution frame in frames.*";
saveJson();
console.log(`[ov2] part ${PART} done; capture.json updated in ${path.relative(ROOT, HERE)}`);
