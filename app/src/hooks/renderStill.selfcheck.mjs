// renderStill.selfcheck.mjs — #2674: the canvas header's camera button
// fires the Pipeline panel's render-still action, not a copy of it.
//
// Pins, in two halves:
//   source — hooks/renderStill.mjs is the ONLY one of the three surfaces
//     that imports renderFinal; both buttons (RenderFinalBlock's RENDER
//     STILL, CanvasPanel's camera button) import and call the shared
//     runRenderStill; the header button exists, is labelled, and disables
//     off the same store flag the panel disables off.
//   behaviour — runRenderStill itself: a call while a render is in flight
//     is a silent no-op (no flag emit, no render attempt); a call with no
//     live loop fails honestly through onError and still raises + clears
//     the shared EXPORT_RENDERING flag in order.
// Run: node src/hooks/renderStill.selfcheck.mjs

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { on, Events } from '../composition/eventBus.js';
import { runRenderStill } from './renderStill.mjs';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(SRC, rel), 'utf8');

let checks = 0;
const failures = [];
const check = (ok, msg) => {
  checks += 1;
  if (!ok) failures.push(msg);
};

// ── source pins ─────────────────────────────────────────────────────────
const action = read('hooks/renderStill.mjs');
const canvas = read('panels/CanvasPanel.jsx');
const block = read('panels/pipeline/RenderFinalBlock.jsx');

check(/export async function runRenderStill/.test(action), 'renderStill.mjs exports runRenderStill');
check(
  /import \{ renderFinal \} from '\.\/useMediaExport\.js'/.test(action),
  'the shared action is the one that calls renderFinal',
);
check(
  /from '\.\.\/hooks\/renderStill\.mjs'/.test(canvas) && /runRenderStill\(/.test(canvas),
  'CanvasPanel imports and calls runRenderStill',
);
check(
  /from '\.\.\/\.\.\/hooks\/renderStill\.mjs'/.test(block) && /runRenderStill\(/.test(block),
  'RenderFinalBlock imports and calls runRenderStill',
);
check(!/renderFinal|captureStill/.test(canvas), 'CanvasPanel never touches renderFinal/captureStill directly');
check(!/renderFinal|captureStill/.test(block), 'RenderFinalBlock no longer calls renderFinal/captureStill directly');
check(/aria-label="Render still"/.test(canvas), 'the header button carries the Render still label');
check(
  /disabled=\{rendering\}/.test(canvas) && /useStore\(\(s\) => s\.isRendering\)/.test(canvas),
  'the header button disables off the shared isRendering store flag',
);
check(
  /useStore\(\(s\) => s\.seed\)/.test(canvas) && /useStore\(\(s\) => s\.exportResolution\)/.test(canvas),
  'the header button reads seed + exportResolution from the store, like the panel',
);

// ── behaviour ───────────────────────────────────────────────────────────
const flagEvents = [];
const off = on(Events.EXPORT_RENDERING, (p) => flagEvents.push(p));

const base = {
  glLoopRef: { current: null },
  palette: { id: 'selfcheck' },
  seed: 255,
  layoutParams: {},
  exportResolution: 1,
  accumOn: false,
};

// In flight already: no-op — returns false, no flag traffic, no error.
let err = null;
const guarded = await runRenderStill({ ...base, isRendering: true, onError: (m) => (err = m) });
check(guarded === false, 'guard: returns false while a render is in flight');
check(flagEvents.length === 0, 'guard: emits no EXPORT_RENDERING while in flight');
check(err === null, 'guard: a no-op is not an error');

// No live loop: the render attempt fails, onError hears it, and the flag
// still goes up then down in order (the UI must not stick on RENDERING).
const ran = await runRenderStill({ ...base, isRendering: false, onError: (m) => (err = m) });
check(ran === false, 'failure: returns false when the render cannot run');
check(typeof err === 'string' && err.includes('live GL loop'), 'failure: onError receives the loop failure message');
check(flagEvents.length === 2, 'failure: exactly two EXPORT_RENDERING emits (up, then down)');
check(
  flagEvents[0] && flagEvents[0].rendering === true && flagEvents[0].kind === 'still',
  "failure: first emit raises the flag with kind 'still'",
);
check(
  flagEvents[1] && flagEvents[1].rendering === false && flagEvents[1].kind === null,
  'failure: second emit clears the flag',
);
if (typeof off === 'function') off();

if (failures.length) {
  console.error(`renderStill.selfcheck: ${failures.length} FAILURES\n` + failures.map((f) => `  - ${f}`).join('\n'));
  process.exit(1);
}
console.log(`renderStill.selfcheck: ok (${checks} checks)`);
