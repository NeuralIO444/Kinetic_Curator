// node src/gl/liveResolve.castType.selfcheck.mjs
// #2600 (Casting C5) — the resolver end: input.castOn with an armed poem. The poem's padded box keeps the ordinary marks
// out (full voice, whisper), the heroes stand, and without castOn the frame is the frame it always was.
import assert from 'node:assert/strict';
import { createLiveResolver } from './liveResolve.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { fieldRoomZonePx } from '../engine/buildPlacements.js';
import { placePiece } from '../poets/placement.js';
import { GIBSON } from '../poets/gibson.js';

let n = 0;
const ok = (name) => console.log(`  ok ${++n} — ${name}`);
const W = 1000;
const H = 700;
const lcg = (s) => () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
const piece = GIBSON[0];
const { stamps, layout } = placePiece(piece, lcg(1), { aspect: W / H });
const form = (over = {}) => ({ poetId: 'gibson', pieceId: piece.id, layout, aspect: W / H, stamps, ...over });
const HEROES = [
  { id: 'user:cn-00000001', category: 'construct', weight: 'medium', svg: '<g><circle cx="50" cy="50" r="30"/></g>' },
  {
    id: 'user:cn-00000003',
    category: 'construct',
    weight: 'medium',
    svg: '<g><rect x="20" y="20" width="60" height="60"/></g>',
  },
];
const L = { id: 'lyr-a', name: 'a', visible: true, layerBlendMode: 'normal', layerOpacity: 1 };
const input = (fieldForm, extra = {}) => ({
  canvasW: W,
  canvasH: H,
  layers: [L],
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: 7,
  paletteId: 'bone',
  userPalettes: [],
  enabledAssets: {
    geo_circle_01: true,
    geo_square_01: true,
    org_blob_01: true,
    [HEROES[0].id]: true,
    [HEROES[1].id]: true,
  },
  assetWeightOverrides: {},
  customAssets: HEROES,
  lockedParams: {},
  scaleMul: 1,
  alphaBoost: 0,
  assetAttach: {},
  loopTimeMs: 16,
  dtSec: 1 / 60,
  layoutParams: {
    ...DEFAULT_LAYOUT_PARAMS,
    mode: 'grid',
    count: 120,
    scale: [0.4, 0.8],
    kinemeBreath: 0,
    kinemePulse: 0,
    kinemeDrift: 0,
    ...(fieldForm ? { fieldForm } : null),
  },
  ...extra,
});
const itemsOf = (inp) =>
  createLiveResolver()
    .resolveLayers(inp)
    .flatMap((e) => e.items || []);
const isMark = (it) => /^p\d+-/.test(it.key || '') && !HEROES.some((h) => h.id === it.assetId);

{
  for (const [name, over] of [
    ['full', {}],
    ['whisper', { register: 'whisper' }],
  ]) {
    const f = form(over);
    const [x0, y0, x1, y1] = fieldRoomZonePx(f.stamps, f.aspect, W, H);
    const on = itemsOf(input(f, { castOn: true }));
    const off = itemsOf(input(f));
    const inBox = (it) => it.x > x0 && it.x < x1 && it.y > y0 && it.y < y1;
    assert.ok(on.filter(isMark).length > 20, `${name}: marks dealt`);
    assert.equal(on.filter(isMark).filter(inBox).length, 0, `${name}: no mark centre in the padded box`);
    assert.ok(off.filter(isMark).filter(inBox).length > 0, `${name}: castOn absent leaves marks there`);
    assert.ok(
      on.some((it) => /^h\d+-/.test(it.key || '')),
      `${name}: heroes stand`,
    );
    assert.ok(!off.some((it) => /^h\d+-/.test(it.key || '')), `${name}: no hero without castOn`);
    // castOn: false / absent are the same frame
    assert.equal(
      JSON.stringify(itemsOf(input(f, { castOn: false }))),
      JSON.stringify(off),
      `${name}: castOn false = absent`,
    );
  }
  ok(
    'through the resolver: the poem’s box keeps marks out in full and whisper; heroes stand; no castOn = the old frame',
  );
}
console.log(`liveResolve.castType.selfcheck: ${n} checks ok`);
