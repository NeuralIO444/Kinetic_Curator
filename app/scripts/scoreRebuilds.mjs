// node scripts/scoreRebuilds.mjs [complex|simple|all] [--json out.json]
// #2630 — DEV-ONLY scorer for the rebuild decomposer (src/engine/rebuildDecompose.js). Rebuilds every library mark
// from the kc-rebuild/1 kit and scores each by alpha IoU at 128 px against the original, using @resvg/resvg-js.
// The scoring helpers live in ./rebuildScore.mjs (shared with the B3 bake, scripts/bakeRebuilds.mjs); the rasteriser,
// @resvg/resvg-js, is a devDependency that nothing under src/ may import (the bundle stays clean).
// If it is missing: `npm i --no-save @resvg/resvg-js`. Audit to reproduce: docs/design/stage-reachability-audit-2026-11-30.md §3.
import fs from 'node:fs';
import { decomposeSvg } from '../src/engine/rebuildDecompose.js';
import { renderRebuild, REBUILD_MAX_PIECES } from '../src/engine/rebuild.js';
import { ASSETS } from '../src/data/assets/index.js';
import { renderAll, isComplex, mask, iou, isMark } from './rebuildScore.mjs';

const args = process.argv.slice(2);
const jsonAt = args.includes('--json') ? args[args.indexOf('--json') + 1] : null;
const which = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--json') || 'complex';

const pick = ASSETS.filter(
  (a) => isMark(a) && (which === 'all' || (which === 'complex' ? isComplex(a.svg || '') : !isComplex(a.svg || ''))),
);

const out = [];
for (const a of pick) {
  let pieces = [];
  let score = 0;
  let scoreCap = 0;
  let err = null;
  try {
    pieces = decomposeSvg(a.svg);
    const orig = mask(a.svg);
    score = iou(orig, mask(renderAll(pieces)));
    scoreCap = pieces.length > REBUILD_MAX_PIECES ? iou(orig, mask(renderRebuild(pieces))) : score;
  } catch (e) {
    err = e.message;
  }
  const kinds = {};
  for (const p of pieces) kinds[p.k] = (kinds[p.k] || 0) + 1;
  out.push({ id: a.id, n: pieces.length, iou: +score.toFixed(3), iouCap: +scoreCap.toFixed(3), kinds, err });
}

const bucket = { '>=0.97': 0, '0.90-0.97': 0, '0.75-0.90': 0, '<0.75': 0 };
for (const o of out)
  bucket[o.iou >= 0.97 ? '>=0.97' : o.iou >= 0.9 ? '0.90-0.97' : o.iou >= 0.75 ? '0.75-0.90' : '<0.75']++;
const counts = out.map((o) => o.n).sort((a, b) => a - b);
console.log(which, 'marks', out.length, 'fidelity', JSON.stringify(bucket));
console.log('reach >= 0.90:', out.filter((o) => o.iou >= 0.9).length, 'of', out.length);
console.log(
  'capped at 64 (what a record holds): reach >= 0.90:',
  out.filter((o) => o.iouCap >= 0.9).length,
  'of',
  out.length,
);
console.log(
  'median pieces',
  counts[counts.length >> 1],
  '| over 16:',
  counts.filter((n) => n > 16).length,
  '| over 64:',
  counts.filter((n) => n > 64).length,
);
console.log('errors', out.filter((o) => o.err).length);
console.log(
  'worst',
  [...out]
    .sort((a, b) => a.iou - b.iou)
    .slice(0, 12)
    .map((o) => `${o.id}:${o.iou}/${o.n}`)
    .join(' '),
);
if (jsonAt) fs.writeFileSync(jsonAt, JSON.stringify(out, null, 1));
