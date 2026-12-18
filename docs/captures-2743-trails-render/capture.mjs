// node docs/captures-2743-trails-render/capture.mjs  (from app/) — TRAILS vs ACCUM `ribbon`, SAME seed, same frames.
// Marks: eight SCRIPTED movers (see below).
// 360 frames at 30 fps (beat 500 ms -> 24 beats). Four stills, all 960x540, all through the SAME renderer the app runs (software GL):
//   marks.png   the last frame, no trail pass, no ACCUM
//   trails.png  that frame + the TRAILS pass (dial 1)
//   dial25.png  that frame + TRAILS dial 0.25 (linger 1 beat)
//   ribbon.png  the last 40 frames through ACCUM `ribbon`
import { writeFileSync } from 'node:fs';
import { createTrailStage } from '../../app/src/engine/trailStage.mjs';
import { buildSceneContract } from '../../app/src/gl/sceneContract.js';
import { trailInstances } from '../../app/src/gl/trailLines.mjs';
import { renderViaGL, renderAccumViaGL, closeGlDriver } from '../../app/src/gl/parity/glDriver.mjs';
import { encodePng } from '../../tools/gl-inspector/rig/lib/rig.mjs';

const W = 960;
const H = 540;
const doc = { seed: 7, layers: [{ id: 'lyr-a', type: 'content' }], paletteId: 'bone' };
const contractOf = (resolved) => buildSceneContract({ doc, resolvedLayers: resolved, caps: null, accum: null });

// SCRIPTED movers. In this rig the resolver's own marks drift ~4 px/s (measured: about 0.13 px a frame each), which at the
// record's 10 px spacing and 4-beat linger leaves lines too short to see; real movers are cast heroes/creatures/beasts. So the
// capture drives the REAL trailStage + trailInstances + GL pass with eight scripted Lissajous movers, and gives ACCUM `ribbon`
// the very same frames. Seed 7 picks the paths.
const KINDS = ['geo_circle_01', 'geo_square_01', 'org_blob_01'];
const INKS = ['#e8c547', '#4ec9b0', '#d16ba5', '#7fb0ff', '#f08a4b', '#9be564', '#c792ea', '#f4f1de'];
const at = (k, ms) => {
  const t = ms / 1000;
  const a = 1 + (k % 4) * 0.37 + (7 % 5) * 0.05;
  const b = 1.3 + (k % 3) * 0.41;
  return { x: 500 + Math.sin(t * 0.9 * a + k) * (330 - k * 12), y: 350 + Math.cos(t * 0.7 * b + k * 1.7) * (240 - k * 8) };
};
const resolvedAt = (ms, stage) => {
  const items = INKS.map((color, k) => {
    const p = at(k, ms);
    return { assetId: KINDS[k % 3], x: p.x, y: p.y, scale: 0.5, rotation: 0, color, accent: color, alpha: 100, key: `m${k}`, seedOffset: 0 };
  });
  const layer = { id: 'lyr-a', type: 'content', items };
  if (stage) {
    layer.trails = stage.lines('lyr-a');
  }
  return [layer];
};
const run = (dial) => {
  const stage = dial ? createTrailStage() : null;
  const out = [];
  for (let f = 0; f <= 360; f++) {
    const ms = (f / 30) * 1000;
    if (stage) {
      stage.begin({ loopMs: ms, beatMs: 500, amount: dial });
      stage.observe('lyr-a', resolvedAt(ms, null)[0].items);
      stage.end();
    }
    out.push(resolvedAt(ms, stage));
  }
  return out;
};
const plain = run(0);
const withTrails = run(1);
const dial25 = run(0.25);
const last = (frames) => frames[frames.length - 1];

const stats = {};
const png = (name, img) => writeFileSync(new URL(`./${name}.png`, import.meta.url), encodePng(img.width, img.height, img.pixels, 4));
const opts = { width: W, height: H, bg: '#101010' };

png('marks', await renderViaGL(contractOf(last(plain)), opts));
for (const [name, frames] of [['trails', withTrails], ['dial25', dial25]]) {
  const res = last(frames);
  const t = trailInstances(res);
  stats[name] = { lines: res[0].trails?.length ?? 0, segments: t?.['lyr-a']?.count ?? 0 };
  png(name, await renderViaGL(contractOf(res), { ...opts, trails: t }));
}
const tail = plain.slice(-40).map((res) => contractOf(res));
png('ribbon', await renderAccumViaGL(tail, { ...opts, ribbon: true, fade: 0.9, flow: 0.4 }));
await closeGlDriver();
writeFileSync(new URL('./stats.json', import.meta.url), JSON.stringify(stats, null, 2));
console.log(JSON.stringify(stats));
