// rig.selfcheck.mjs — #2781: the capture rig's pure parts, with no browser. The browser
// half (a real capture at both widths, byte-checked across two runs) is proven by
// running `npm run capture -- --scene cast-on`; this pins what decides a capture's file
// name, its refusal and its pixels.
import { inflateSync } from 'node:zlib';
import {
  WIDTHS,
  WALL_CLOCK_READOUTS,
  captureName,
  stageName,
  slug,
  RigFailure,
  FAILURES,
  isBlank,
  encodePng,
  pixelDelta,
} from '../rig/lib/rig.mjs';
import { SCENES, CAST_ON } from '../rig/scenes.mjs';
import { gridToFrame } from '../bench/lib/scenePage.mjs';
import { verifyPinned, PINNED_SCENE } from '../bench/pinnedScene.mjs';

let n = 0;
let failed = 0;
function ok(cond, msg) {
  n++;
  if (cond) console.log(`ok ${n} - ${msg}`);
  else {
    failed++;
    console.log(`not ok ${n} - ${msg}`);
  }
}

// --- widths and names --------------------------------------------------------
{
  ok(
    WIDTHS.length === 2 &&
      WIDTHS[0].name === 'desktop' &&
      WIDTHS[0].viewport.width === 1440 &&
      WIDTHS[0].viewport.height === 900 &&
      WIDTHS[1].name === 'phone' &&
      WIDTHS[1].viewport.width === 390 &&
      WIDTHS[1].viewport.height === 844,
    'desktop 1440×900 and phone 390×844 — the #2606 close-out sizes',
  );
  ok(
    Object.isFrozen(WIDTHS) && WIDTHS.every((w) => Object.isFrozen(w) && Object.isFrozen(w.viewport)),
    'widths are frozen',
  );
  const d = captureName('cast-on', WIDTHS[0]);
  const p = captureName('cast-on', WIDTHS[1]);
  ok(
    d === 'cast-on--desktop-1440x900.png' && p === 'cast-on--phone-390x844.png',
    `names encode scene + width + size (${d}, ${p})`,
  );
  ok(d !== p, 'the two widths never share a file name');
  ok(
    stageName('cast-on', WIDTHS[1], { width: 1000, height: 700 }) === 'cast-on--phone-stage-1000x700.png',
    'stage name carries the width too',
  );
  ok(slug('Cast On!') === 'cast-on', 'scene names are slugged');
  let threw = null;
  try {
    slug('***');
  } catch (e) {
    threw = e;
  }
  ok(threw instanceof RigFailure && threw.code === 'BAD_SCENE_NAME', 'an unusable scene name is a named refusal');
}

// --- refusals ------------------------------------------------------------------
{
  const codes = Object.keys(FAILURES);
  for (const c of [
    'STILL_TIMEOUT',
    'LOAD_MISMATCH',
    'EXPECT_FAILED',
    'NO_PRESENTED_FRAME',
    'BLANK_FRAME',
    'NOT_ADVANCED',
    'FRAME_SIZE_MISMATCH',
    'SCREENSHOT_FAILED',
    'NOT_BYTE_STABLE',
  ])
    ok(codes.includes(c), `refusal ${c} exists`);
  const e = new RigFailure('BLANK_FRAME', 'all black');
  ok(e.code === 'BLANK_FRAME' && e.message === 'BLANK_FRAME: all black', 'a refusal carries its code and reason');
}

// --- frame checks ----------------------------------------------------------------
{
  ok(isBlank({ rgb: new Uint8Array(30) }), 'an all-black frame is blank');
  ok(isBlank({ rgb: new Uint8Array(30).fill(200) }), 'any single colour is blank');
  const f = new Uint8Array(30).fill(10);
  f[29] = 11;
  ok(!isBlank({ rgb: f }), 'one pixel off is not blank');
  ok(isBlank(null) && isBlank({ rgb: new Uint8Array(0) }), 'no frame is blank');
}

// --- the presented-frame read: one cell per pixel rebuilds the frame exactly ------
{
  // A copy of the app's grid sampler (app/src/gl/liveLoop.mjs window.__kcPresentedGrid).
  const sampler = (pixels, width, height, cells) => {
    const grid = [];
    for (let cy = 0; cy < cells; cy++) {
      for (let cx = 0; cx < cells; cx++) {
        const x0 = Math.floor((cx * width) / cells);
        const x1 = Math.max(x0 + 1, Math.floor(((cx + 1) * width) / cells));
        const y0 = Math.floor((cy * height) / cells);
        const y1 = Math.max(y0 + 1, Math.floor(((cy + 1) * height) / cells));
        let r = 0;
        let g = 0;
        let b = 0;
        let k = 0;
        for (let y = y0; y < y1; y += 2) {
          for (let x = x0; x < x1; x += 2) {
            const o = (y * width + x) * 4;
            r += pixels[o];
            g += pixels[o + 1];
            b += pixels[o + 2];
            k++;
          }
        }
        grid.push(r / k, g / k, b / k);
      }
    }
    return grid;
  };
  let seed = 7;
  const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) & 0xff;
  for (const [w, h] of [
    [50, 35],
    [35, 50],
    [64, 64],
    [37, 11],
  ]) {
    const rgba = new Uint8Array(w * h * 4).map(() => rnd());
    const cells = Math.max(w, h);
    const grid = Uint8Array.from(sampler(rgba, w, h, cells), (v) => Math.round(v));
    const back = gridToFrame(grid, w, h, cells);
    let same = !!back;
    for (let i = 0; same && i < w * h; i++)
      for (let c = 0; c < 3; c++) if (back[i * 3 + c] !== rgba[i * 4 + c]) same = false;
    ok(same, `a ${w}×${h} frame rebuilt from a ${cells}-cell grid is pixel-exact`);
  }
  ok(gridToFrame(new Uint8Array(10 * 10 * 3), 20, 10, 10) === null, 'too few cells: refused (null), never guessed');
  ok(gridToFrame(new Uint8Array(5), 2, 2, 2) === null, 'a grid of the wrong length is refused');
}

// --- PNG encode: valid, lossless, deterministic ------------------------------------
{
  const w = 7;
  const h = 5;
  const px = new Uint8Array(w * h * 3).map((_, i) => (i * 37) & 0xff);
  const a = encodePng(w, h, px, 3);
  const b = encodePng(w, h, px, 3);
  ok(a.equals(b), 'same pixels → same bytes');
  ok(a.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'PNG signature');
  // Decode by hand (the encoder writes filter 0 on every row).
  let p = 8;
  let ihdr = null;
  const idat = [];
  while (p < a.length) {
    const len = a.readUInt32BE(p);
    const type = a.toString('ascii', p + 4, p + 8);
    const data = a.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') ihdr = data;
    if (type === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat));
  let lossless = ihdr.readUInt32BE(0) === w && ihdr.readUInt32BE(4) === h && ihdr[9] === 2;
  for (let y = 0; y < h; y++) {
    if (raw[y * (w * 3 + 1)] !== 0) lossless = false;
    for (let i = 0; i < w * 3; i++) if (raw[y * (w * 3 + 1) + 1 + i] !== px[y * w * 3 + i]) lossless = false;
  }
  ok(lossless, 'decodes back to the same RGB pixels (IHDR, filter 0, inflate)');
  ok(encodePng(1, 1, new Uint8Array([1, 2, 3, 4]), 4).length > 0, 'RGBA encodes too');
  let threw = false;
  try {
    encodePng(2, 2, new Uint8Array(5), 3);
  } catch {
    threw = true;
  }
  ok(threw, 'a short buffer is an error, not a padded image');
}

// --- pixel deltas (the NOT_BYTE_STABLE report) -------------------------------------
{
  const img = (vals) => ({ w: 2, h: 2, ch: 3, data: Uint8Array.from(vals) });
  const a = img([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  ok(pixelDelta(a, a).pixels === 0, 'identical images: 0 pixels');
  const d = pixelDelta(a, img([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 60]));
  ok(d.pixels === 1 && d.max === 48 && d.box.join(',') === '1,1,1,1', 'one pixel, its max and its box');
  ok(pixelDelta(a, { w: 1, h: 4, ch: 3, data: a.data }).sizeDiffers, 'different sizes are said');
}

// --- masks: wall-clock readouts only ------------------------------------------------
{
  ok(
    WALL_CLOCK_READOUTS.length === 2 &&
      WALL_CLOCK_READOUTS.every((s) => s.startsWith('.master-bar ')) &&
      Object.isFrozen(WALL_CLOCK_READOUTS),
    'only the master bar frame-cost pill and meter values are blanked',
  );
  ok(!WALL_CLOCK_READOUTS.some((s) => /cast|build|canvas/i.test(s)), 'no scene readout is ever blanked');
}

// --- the cast-on scene ----------------------------------------------------------------
{
  const r = CAST_ON.recipe;
  ok(SCENES['cast-on'] === CAST_ON && CAST_ON.issue === 2606, 'cast-on is the #2606 capture');
  ok(CAST_ON.outDir === 'docs/captures-2606-cast-list', 'it lands beside the #2606 originals');
  ok(
    r.cast === true && r.assets.includes('user:cn-51f4920b'),
    'CAST on, with one house construct on stage (the hero the cast needs)',
  );
  ok(r.dishLife === false && r.dishFluid === false && r.evolve === false, 'no forces, no evolve: the factory scene');
  ok(CAST_ON.warmup === 300 && CAST_ON.frames === 90, 'the measured settle: 300 warm-up + 90 frames');
  ok(
    typeof CAST_ON.expectInPage === 'function' && CAST_ON.focus === '[data-testid="cast-list"]',
    'it checks and frames the Cast list',
  );
  ok(Object.isFrozen(CAST_ON) && Object.isFrozen(r) && Object.isFrozen(r.assets), 'the scene is frozen');
}

// --- the pinned format's optional fields (assets, cast) -----------------------------------
{
  const read = {
    seed: CAST_ON.recipe.seed,
    seedOffsets: { spatial: 0 },
    paletteId: 'praystation',
    layoutParams: { mode: 'fibonacci', count: 240 },
    dishLife: false,
    dishFluid: false,
    evolveMode: false,
    enabledAssets: Object.fromEntries(CAST_ON.recipe.assets.map((a) => [a, true])),
    castOn: true,
  };
  ok(verifyPinned(read, CAST_ON.recipe).length === 0, 'an exact cast-on readback passes');
  const missing = verifyPinned(
    { ...read, enabledAssets: { ...read.enabledAssets, 'user:cn-51f4920b': false } },
    CAST_ON.recipe,
  );
  ok(missing.length === 1 && /enabledAssets/.test(missing[0]), 'a construct that did not land is named');
  const off = verifyPinned({ ...read, castOn: false }, CAST_ON.recipe);
  ok(off.length === 1 && /castOn/.test(off[0]), 'CAST not on is named');
  ok(
    verifyPinned({ ...read, enabledAssets: null }, CAST_ON.recipe).some((m) => /unreadable/.test(m)),
    'an unreadable asset list fails',
  );
  ok(!('assets' in PINNED_SCENE) && !('cast' in PINNED_SCENE), "the bench's own pinned scene carries neither field");
}

console.log(`\n${n - failed}/${n} rig checks ok`);
if (failed) process.exit(1);
