// node docs/captures-2747-wash-ripple/capture.mjs  (from the repo root, app deps installed) — teamLab TL5.2 (#2747).
// Resolver + wash level capture of a palette press, WASH (hop ranked, law v1) vs the FADE default, plus WASH under
// law v0 (today's Euclidean wash) for the record. Writes stills (one strip per mode) and timeline.json.
// Stills are rendered from the resolver's own item positions and the wash-adjusted colours, rasterised once in Chromium.
import { writeFileSync } from 'node:fs';
import { chromium } from '../../app/node_modules/playwright/index.mjs';
import { createLiveResolver } from '../../app/src/gl/liveResolve.mjs';
import { createTintWash, paletteIdentity } from '../../app/src/gl/tintWash.mjs';
import { applyWash } from '../../app/src/gl/tintWash.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../../app/src/data/layout-modes.js';

const MIX = 3; // seconds — a long press so the front is easy to read
const L = { id: 'lyr-a', name: 'a', visible: true, layerBlendMode: 'normal', layerOpacity: 1 };
const input = (ms, paletteId) => ({
  canvasW: 1000,
  canvasH: 700,
  layers: [L],
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: 7,
  paletteId,
  userPalettes: [],
  enabledAssets: { geo_circle_01: true },
  assetWeightOverrides: {},
  customAssets: [],
  lockedParams: {},
  scaleMul: 1,
  alphaBoost: 0,
  assetAttach: {},
  loopTimeMs: ms,
  dtSec: 1 / 30,
  beatMs: 500,
  layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'grid', count: 120, scale: [0.6, 0.6], kinemeBreath: 0, kinemePulse: 0, kinemeDrift: 0 },
});

const run = (mode, law) => {
  const r = createLiveResolver();
  const wash = createTintWash();
  let last = null;
  const frames = {};
  const SHOTS = [0.15, 0.35, 0.55, 0.8];
  const press = 1000; // ms
  for (let f = 0; f <= 30 * 8; f++) {
    const ms = (f * 1000) / 30;
    const pal = ms < press ? 'hydra' : 'folktotem';
    const resolved = r.resolveLayers(input(ms, pal));
    const id = paletteIdentity(pal, {}, []);
    const ev = wash.update({ identity: id, mode, mixSeconds: MIX, now: ms, seed: 7, bg: '#000', lastResolved: last, ...(law === undefined ? {} : { law }) });
    if (ev.washing) applyWash(resolved, ev);
    last = resolved;
    const t = ev.washing ? ev.t : ms >= press ? 1 : 0;
    for (const s of SHOTS) if (!frames[s] && t >= s) frames[s] = resolved[0].items.map((i) => ({ x: i.x, y: i.y, c: i.color, s: i.scale || 1 }));
    if (ms === 0) frames.before = resolved[0].items.map((i) => ({ x: i.x, y: i.y, c: i.color, s: i.scale || 1 }));
  }
  return frames;
};
const modes = { 'FADE-default': run('FADE'), 'WASH-law1-hop': run('WASH', 1), 'WASH-law0-euclid': run('WASH', 0) };
const SHOTS = ['before', '0.15', '0.35', '0.55', '0.8'];
const svg = (items) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="280" viewBox="0 0 1000 700" style="background:#0b0b0b">` +
  items.map((i) => `<rect x="${i.x - 18}" y="${i.y - 18}" width="36" height="36" fill="${i.c}"/>`).join('') +
  `</svg>`;
const html = `<body style="margin:0;background:#000;color:#ccc;font:14px monospace">${Object.entries(modes)
  .map(([name, fr]) => `<div style="padding:6px">${name} — press at t=0; frames at wash t = ${SHOTS.join(' | ')}</div><div style="display:flex;gap:6px">${SHOTS.map((s) => svg(fr[s] || [])).join('')}</div>`)
  .join('')}</body>`;
writeFileSync(new URL('./strip.html', import.meta.url), html);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 2030, height: 1000 } });
await p.setContent(html);
await p.screenshot({ path: new URL('./ripple-strips.png', import.meta.url).pathname });
await b.close();
// numbers: how many items are still old / mid / new at each shot, per mode
const count = (items, before, after) => items.reduce((a, i, k) => ((i.c === before[k].c ? a.old++ : i.c === after[k].c ? a.neu++ : a.mid++), a), { old: 0, mid: 0, neu: 0 });
const out = {};
for (const [name, fr] of Object.entries(modes)) {
  out[name] = {};
  for (const s of SHOTS.slice(1)) out[name][s] = count(fr[s] || [], fr.before, fr['0.8'].map((i) => i) && fr['0.8']);
}
writeFileSync(new URL('./timeline.json', import.meta.url), JSON.stringify({ mix: MIX, note: 'old = still the pre-press colour, neu = equal to the t=0.8 colour', counts: out }, null, 1));
console.log(JSON.stringify(out));
