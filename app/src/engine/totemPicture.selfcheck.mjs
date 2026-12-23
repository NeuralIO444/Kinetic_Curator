// node src/engine/totemPicture.selfcheck.mjs — #3022: a picture as TOTEM's shape.
//   A net      dark on light, light on dark and a see-through logo all give the figure; a flat picture gives nothing; no frame shows
//   B param    the net packs to a short string and back, survives the sanitizer, and junk is dropped
//   C stage    the picture is TOTEM's shape, before any upload; FILL never takes it; two pictures are two shapes
//   D private  the picture is no asset: nothing is added to the library, and no mark drawn is one that was not there
import assert from 'node:assert/strict';
import { PICTURE_MAX, packPicture, pictureNet, pictureShape, pictureSize } from './totemPicture.mjs';
import { layoutShape } from './fillShape.mjs';
import { totemMap } from './totem.mjs';
import { buildPlacements } from './buildPlacements.js';
import { DEFAULT_LAYOUT_PARAMS, normalizeLayoutParams } from '../data/layout-modes.js';
import { useStore } from '../state/store.js';

let n = 0;
const ok = (name) => {
  n++;
  console.log(`  [ok] ${name}`);
};

const size = pictureSize(1200, 900);
assert.deepEqual(size, { w: 224, h: 168 });
assert.deepEqual(pictureSize(4000, 10), { w: 224, h: 32 }, 'a strip keeps a few rows');
/** A disc with a hole in it, `ink` on `paper`, both [grey, alpha]; `r` in picture heights, middle at `cx`, `cy` in 0..1. */
function picture(ink, paper, { noise = 0, r = 0.35, cx = 0.5, cy = 0.5 } = {}) {
  const { w, h } = size;
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const d = Math.hypot(x - w * cx, y - h * cy) / h;
      const [v, a] = d < r && d > r / 3 ? ink : paper;
      const j = noise * (((x * 7919 + y * 104729) % 17) / 8 - 1);
      px.set([v + j, v + j, v + j, a], (y * w + x) * 4);
    }
  return pictureNet(px, w, h);
}
/** The net at a place in 0..1. */
const see = ({ cols, rows, at }, u, v) => at[Math.floor(v * rows) * cols + Math.floor(u * cols)];

// ---- A
{
  const looks = {
    'dark on light': picture([30, 255], [230, 255], { noise: 12 }),
    'light on dark': picture([240, 255], [20, 255], { noise: 12 }),
    'faint on grey': picture([110, 255], [150, 255], { noise: 4 }),
    logo: picture([0, 255], [0, 0]),
    'small and off to one side': picture([30, 255], [230, 255], { r: 0.12, cx: 0.3, cy: 0.35 }),
  };
  for (const [name, net] of Object.entries(looks)) {
    assert.ok(
      Math.max(net.cols, net.rows) === PICTURE_MAX && Math.abs(net.cols - net.rows) < 7,
      `${name}: cut to the figure`,
    );
    const [ring, hole] = [Math.min(see(net, 0.2, 0.5), see(net, 0.5, 0.8)), see(net, 0.5, 0.5)];
    assert.ok(ring > 0.85 && hole < 0.2, `${name}: the ring ${ring}, its hole ${hole}`);
    for (const [u, v] of [
      [0, 0],
      [0.99, 0],
      [0, 0.99],
      [0.99, 0.99],
    ])
      assert.ok(see(net, u, v) < 0.2, `${name}: nothing in the corners`);
  }
  assert.equal(picture([200, 255], [200, 255], { noise: 6 }), null, 'one flat tone');
  assert.equal(picture([0, 0], [0, 0]), null, 'an empty logo');
  // a figure that runs off the picture: the frame fades, so no straight edge
  const { w, h } = size;
  const px = new Uint8ClampedArray(w * h * 4);
  for (let k = 0; k < w * h; k++) px.set(k % w > w * 0.6 ? [10, 10, 10, 255] : [220, 220, 220, 255], k * 4);
  const half = pictureNet(px, w, h);
  assert.ok(see(half, 0.5, 0.5) > 0.85 && see(half, 0.99, 0.5) < 0.15 && see(half, 0.5, 0.99) < 0.15);
  ok('a figure is found dark on light, light on dark, faint, cut out or small; nothing in a flat one; no frame');
}

// ---- B
const net = picture([30, 255], [230, 255], { noise: 12 });
const { cols, rows, at } = net;
const value = packPicture(net);
{
  assert.ok(value.length < 2200, `${value.length} characters`);
  const back = pictureShape(value);
  assert.deepEqual([back.w, back.h, back.net.cols, back.net.rows], [cols, rows, cols, rows]);
  for (let k = 0; k < at.length; k++) assert.ok(Math.abs(back.net.at[k] - at[k]) <= 1 / 30 + 1e-6);
  assert.equal(pictureShape(value), back, 'read once');
  const big = packPicture({ cols: 56, rows: 56, at: new Float32Array(56 * 56).fill(1) });
  for (const v of [value, big]) assert.equal(normalizeLayoutParams({ mode: 'totem', fillShape: v }).fillShape, v);
  const small = packPicture({ cols: 9, rows: 9, at: new Float32Array(81).fill(1) }); // an odd number of places
  assert.equal(pictureShape(small).net.at[80], 1);
  for (const junk of [
    'px:',
    'px:9x9:',
    'px:9x9:!!',
    `px:99x99:${'A'.repeat(20)}`,
    'px:<svg>',
    `px:9x9:${'A'.repeat(9000)}`,
  ]) {
    assert.equal(pictureShape(junk), null, junk.slice(0, 20));
    const kept = normalizeLayoutParams({ mode: 'totem', fillShape: junk }).fillShape;
    assert.ok(kept === undefined || pictureShape(kept) === null);
  }
  assert.ok(!('fillShape' in normalizeLayoutParams({ fillShape: 'px:9x9:!!' })));
  ok(`the net travels as ${value.length} characters and comes back the same; junk is dropped`);
}

// ---- C
const svg = '<svg viewBox="0 0 100 100"><path d="M10 10H90V90H10Z"/></svg>';
const lib = [{ id: 'geo_square_01', svg }];
const mine = [{ id: 'user:a', source: 'upload', svg }];
{
  const pick = (p, uploaded = mine) => layoutShape(p, { uploaded, library: lib, pool: lib });
  const shape = pick({ mode: 'totem', fillShape: value });
  assert.equal(shape.key, value, 'before the newest upload');
  assert.match(
    pick({ mode: 'totem', fillShape: 'px:9x9:AA==' }).key,
    /^user:a/,
    'one that cannot be read is as if absent',
  );
  assert.match(pick({ mode: 'fill', fillShape: value }).key, /^user:a/, 'FILL has no use for it');
  const map = totemMap(shape, 1000, 700);
  const near = { cols: map.nw, rows: map.nh, at: map.near };
  assert.ok(see(near, 0.5, 0.5) < 0.2 && see(near, 0.5, 0.8) > 0.6 && see(near, 0.02, 0.5) === 0);
  const other = pick({ mode: 'totem', fillShape: packPicture(picture([0, 255], [0, 0])) });
  assert.notEqual(totemMap(other, 1000, 700), map, 'another picture is another shape');
  ok('a loaded picture is the shape TOTEM shows, and only TOTEM');
}

// ---- D
{
  const S = () => useStore.getState();
  const before = [JSON.stringify(S().customAssets), JSON.stringify(S().enabledAssets)];
  useStore.setState({ layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'totem' } });
  S().setLayoutParam('fillShape', value);
  assert.equal(S().layoutParams.fillShape, value);
  assert.deepEqual([JSON.stringify(S().customAssets), JSON.stringify(S().enabledAssets)], before);
  S().undo();
  assert.ok(!('fillShape' in S().layoutParams) || S().layoutParams.fillShape === undefined, 'one undo takes it back');
  const { items } = buildPlacements({
    layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'totem', count: 300, totemLiteral: 1, fillShape: value },
    seed: 5,
    activeAssets: lib,
    palette: { swatches: ['#112233', '#ff8800'] },
    canvasW: 1000,
    canvasH: 700,
    phylloSec: 3,
  });
  const seen = items.filter((i) => i.alpha > 0.1);
  assert.ok(seen.length > 20 && seen.every((i) => i.assetId === 'geo_square_01'));
  const hole = seen.filter((i) => Math.hypot(i.x - 500, i.y - 350) < 0.07 * 700).length;
  assert.ok(hole / seen.length < 0.04, `${hole} of ${seen.length} marks in the hole of the ring`);
  ok('the picture is never an asset: only marks that were there already are drawn');
}
console.log(`totemPicture.selfcheck: ${n} checks passed`);
