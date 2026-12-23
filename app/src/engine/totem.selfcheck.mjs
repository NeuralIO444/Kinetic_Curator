// totem.selfcheck.mjs — TOTEM (#3022): a drifting field of marks with a shape in it.
//   A field    even over the stage, and still even after it has drifted for an hour
//   B dial     LITERAL 0 is the field alone; turned up, more and more of what is drawn is inside the shape; a hole is empty
//   C motion   no mark jumps, turns or blinks from one frame to the next, also where it comes round
//   D shape    the player's newest upload, the one they chose, else the column; the cached places are never changed
//   E tile     TOTEM stands where BLOOM did; its own settings come with it and go with it; a locked dial stays; an old BLOOM take plays
import assert from 'node:assert/strict';
import { buildPlacements } from './buildPlacements.js';
import { applyTotem, totemInk } from './totem.mjs';
import { COLUMN, layoutShape } from './fillShape.mjs';
import { totem, TOTEM_MARGIN } from './kernel/sample/totem.js';
import { insideShape } from './kernel/sample/fill.js';
import { DEFAULT_LAYOUT_PARAMS, MODE_IDS, TOTEM_SETUP, normalizeLayoutParams } from '../data/layout-modes.js';
import { STUB_VOICES } from '../data/voices.js';
import { VOICE_DECK } from '../data/voiceDeck.js';
import { MORE_MODES } from '../panels/layout/moreModes.mjs';
import { landLayout } from '../state/layoutKeep.mjs';
import { useStore } from '../state/store.js';

let n = 0;
const ok = (name) => {
  n++;
  console.log(`  [ok] ${name}`);
};
const [W, H, N] = [1000, 700, 640];
const RING = {
  key: 'ring',
  x: 0,
  y: 0,
  w: 100,
  h: 100,
  parts: [{ evenOdd: true, rings: [box(0, 0, 100), box(30, 30, 40)] }],
};
function box(x, y, s) {
  return [
    [x, y],
    [x + s, y],
    [x + s, y + s],
    [x, y + s],
  ];
}
const field = (seed = 7) => {
  const soa = { n: N };
  for (const k of ['x', 'y', 'scale', 'scaleY', 'rotation', 'alpha']) soa[k] = new Float64Array(N);
  soa.index = Int32Array.from({ length: N }, (_, i) => i);
  for (let i = 0; i < N; i++) {
    const p = totem({ i, w: W, h: H, seed });
    [soa.x[i], soa.y[i], soa.scale[i], soa.scaleY[i], soa.alpha[i]] = [p.x, p.y, 1, 1, 1];
    soa.rotation[i] = (i * 47) % 360;
  }
  return soa;
};
const at = (literal, sec = 0, over = {}) => {
  const soa = field();
  const out = applyTotem(soa, { shape: RING, sec, w: W, h: H, literal, ...over });
  return { soa, ...out };
};
/** The share of the ink that lies inside the ring's solid part. */
const share = ({ soa }) => {
  const k = (0.88 * H) / 100;
  const [ox, oy] = [(W - 100 * k) / 2, (H - 100 * k) / 2];
  let [inside, all] = [0, 0];
  for (let i = 0; i < soa.n; i++) {
    const ink = soa.alpha[i] * soa.scale[i] ** 2;
    all += ink;
    if (insideShape(RING.parts, (soa.x[i] - ox) / k, (soa.y[i] - oy) / k)) inside += ink;
  }
  return inside / all;
};

// ---- A
for (const sec of [0, 3600]) {
  const { soa } = at(0, sec);
  const cells = new Array(35).fill(0);
  for (let i = 0; i < N; i++)
    if (soa.x[i] >= 0 && soa.x[i] < W && soa.y[i] >= 0 && soa.y[i] < H)
      cells[Math.floor(soa.y[i] / 140) * 7 + Math.floor(soa.x[i] / (W / 7))]++;
  const mean = cells.reduce((a, b) => a + b) / 35;
  assert.ok(Math.min(...cells) > mean * 0.4 && Math.max(...cells) < mean * 1.8, `even at ${sec} s (${cells})`);
}
ok('the field is even over the stage, and after an hour of drifting too');

// ---- B
{
  const bare = field();
  const none = at(0);
  assert.ok(none.soa.scale.every((v) => v === 1));
  const seen = (i) => none.soa.x[i] > -40 && none.soa.x[i] < W + 40 && none.soa.y[i] > -40 && none.soa.y[i] < H + 40;
  assert.ok(
    none.soa.alpha.every((v, i) => v === 1 || !seen(i)),
    'only out of sight does a mark fade, where it comes round',
  );
  assert.deepEqual([...none.soa.rotation], [...bare.rotation]);
  assert.ok(none.warm.every((v) => v === 0));
  const shares = [0, 0.2, 0.4, 0.6, 0.8, 1].map((v) => share(at(v)));
  for (let i = 1; i < shares.length; i++) assert.ok(shares[i] > shares[i - 1], `LITERAL rises (${shares})`);
  assert.ok(shares[1] < shares[0] + 0.25, `at 20% it is a rumor (${shares})`);
  assert.ok(shares[5] > 0.88, `at 100% it is a poster (${shares})`);
  assert.ok(share(at(1, 0, { sense: 'hole' })) < 0.15, 'HOLE leaves the shape empty');
  const line = at(1, 0, { sense: 'outline' });
  const middle = [...line.soa.x].filter(
    (x, i) => line.soa.alpha[i] > 0.5 && Math.hypot(x - 500, line.soa.y[i] - 350) < 60,
  );
  assert.equal(middle.length, 0, 'OUTLINE keeps to the edge');
  assert.equal(totemInk(['#102040', '#ff8800', '#00ffcc']), '#ff8800');
  assert.match(totemInk([]), /^#/);
  ok('LITERAL walks from the bare field to a poster; HOLE and OUTLINE read the same shape their own way');
}

// ---- C
for (const literal of [0.2, 1]) {
  let was = at(literal, 0);
  let [step, blink, came] = [0, 0, 0];
  for (let f = 1; f < 60 * 60; f += 1) {
    const now = at(literal, f / 60);
    for (let i = 0; i < N; i++) {
      const d = Math.hypot(now.soa.x[i] - was.soa.x[i], now.soa.y[i] - was.soa.y[i]);
      if (d > 200) {
        came++;
        // it comes round where nobody sees it: off the stage, or faded out
        for (const s of [was.soa, now.soa]) {
          const off = s.x[i] < -W * 0.05 || s.x[i] > W * 1.05 || s.y[i] < -H * 0.05 || s.y[i] > H * 1.05;
          assert.ok(off || s.alpha[i] < 0.02, `mark ${i} comes round in sight (${s.x[i]}, ${s.y[i]}, ${s.alpha[i]})`);
        }
        continue;
      }
      step = Math.max(step, d);
      blink = Math.max(blink, Math.abs(now.soa.alpha[i] - was.soa.alpha[i]));
    }
    was = now;
  }
  assert.ok(step < 2.5 && blink < 0.06, `LITERAL ${literal}: ${step} px and ${blink} of alpha a frame at most`);
  assert.ok(came > 3, 'and marks do come round');
}
ok('for a minute no mark jumps or blinks, and one that comes round does it out of sight');

// ---- D
{
  const svg = (d) => `<svg viewBox="0 0 100 100"><path d="${d}"/></svg>`;
  const mark = (id, source) => ({ id, source, svg: svg(`M10 10H90V${90 - id.length}H10Z`) });
  const lib = [mark('geo_square_01')];
  const pick = (params, uploaded) =>
    layoutShape({ mode: 'totem', ...params }, { uploaded, library: lib, pool: lib })?.key;
  assert.equal(pick({}, []), COLUMN.key, 'no upload: the column, never a mark off the pool');
  assert.match(pick({}, [mark('user:a', 'upload'), mark('user:bb', 'upload')]), /^user:bb/);
  assert.match(pick({ fillShape: 'geo_square_01' }, [mark('user:a', 'upload')]), /^geo_square_01/);
  assert.equal(layoutShape({ mode: 'grid', fillShape: 'geo_square_01' }, { library: lib }), null);
  const cache = {};
  const build = (sec) =>
    buildPlacements({
      layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'totem', count: 200, totemLiteral: 0.6 },
      seed: 5,
      activeAssets: lib,
      palette: { swatches: ['#112233', '#ff8800'] },
      canvasW: W,
      canvasH: H,
      phylloSec: sec,
      cache,
    }).items.map((i) => [i.x, i.y, i.scale, i.rotation, i.alpha, i.color]);
  const first = build(4);
  build(30);
  assert.deepEqual(build(4), first, 'the same second is the same picture, whatever was drawn between');
  ok('the shape is the newest upload, the chosen mark, or the column; a second always draws the same');
}

// ---- E
{
  assert.ok(STUB_VOICES.some((v) => v.id === 'totem') && !STUB_VOICES.some((v) => v.id === 'eden'));
  assert.equal(STUB_VOICES.length, 15, 'the grid keeps its size');
  assert.ok(!MORE_MODES.some((m) => m.id === 'eden'), 'and BLOOM is not behind MORE either');
  assert.ok(
    MODE_IDS.includes('eden') && normalizeLayoutParams({ mode: 'eden' }).mode === 'eden',
    'an old BLOOM take plays',
  );

  const grid = { ...DEFAULT_LAYOUT_PARAMS, mode: 'grid', count: 90, fillShape: 'geo_square_01' };
  const on = landLayout(grid, 'totem');
  assert.equal(on.params.count, TOTEM_SETUP.count);
  assert.ok(!('fillShape' in on.params), "FILL's shape is not TOTEM's");
  const tuned = { ...on.params, mode: 'totem', count: 500, totemLiteral: 0.7 };
  const off = landLayout(tuned, 'grid', on.own);
  assert.deepEqual({ ...off.params, mode: 'grid' }, grid, 'away again: everything as it stood');
  const back = landLayout({ ...off.params, mode: 'grid' }, 'totem', off.own);
  assert.deepEqual([back.params.count, back.params.totemLiteral], [500, 0.7], 'and back: as it was left');
  assert.equal(landLayout(grid, 'totem', null, { count: true }).params.count, 90, 'a locked dial stays');
  assert.equal(
    landLayout({ ...grid, totemSense: 'hole' }, 'totem', null, { totemLiteral: true }).params.totemSense,
    'hole',
    "LITERAL's lock holds the shape's kind too",
  );
  assert.equal(landLayout(grid, 'rails').params, grid, 'other tiles are untouched');
  const came = { ...grid, mode: 'totem' };
  assert.deepEqual(
    landLayout(came, 'rails', { count: 500 }),
    { params: came, own: { count: 500 } },
    'no tile, no trade',
  );

  // the store: the ways a player and an undo really go
  const S = () => useStore.getState();
  const KEYS = ['count', 'scale', 'alpha', 'overlap', 'fillShape'];
  const four = (p) => KEYS.map((k) => p[k]);
  const start = { ...DEFAULT_LAYOUT_PARAMS, mode: 'grid', count: 90, overlap: false, fillShape: 'geo_square_01' };
  const land = () => S().commitVoiceMix();
  const fresh = (mode = 'grid') => {
    useStore.setState({
      layoutParams: { ...start, mode },
      layoutOwn: null,
      voiceMix: null,
      undoStack: [],
      redoStack: [],
    });
  };
  const press = (id, wait = true) => (S().loadStubMode(id), wait && land());
  const asStarted = (mode, why) => {
    const { layoutBefore, ...p } = S().layoutParams;
    assert.deepEqual([p.mode, layoutBefore, ...four(p)], [mode, undefined, ...four(start)], why);
  };
  fresh();
  press('totem');
  assert.deepEqual([S().layoutParams.mode, S().layoutParams.count], ['totem', 640], 'one press, the whole setup');
  press('rails');
  asStarted('rails', 'away gives everything back');
  fresh();
  press('totem');
  press('grid', false);
  press('rails');
  asStarted('rails', 'a second press before the first has landed');
  fresh();
  press('totem', false);
  press('rails');
  asStarted('rails', 'away before TOTEM has even landed');
  fresh();
  press('totem');
  press('grid', false);
  S().rerollStubMode('grid');
  assert.deepEqual(
    [S().layoutParams.scale, S().layoutParams.alpha, S().layoutParams.overlap],
    [start.scale, start.alpha, false],
    'a double tap on another tile',
  );
  fresh();
  press('totem');
  press('grid', false);
  press('totem');
  assert.deepEqual([S().layoutParams.mode, S().layoutParams.count], ['totem', 640], 'back before it had left');
  press('rails');
  asStarted('rails', 'and away still gives back the first settings');
  fresh();
  press('totem');
  press('grid');
  S().undo();
  assert.equal(S().layoutParams.mode, 'totem', 'the undo stands on TOTEM again');
  press('rails');
  asStarted('rails', 'an undo carries what stood before');
  fresh();
  press('totem');
  S().undo();
  assert.equal(S().layoutParams.mode, 'grid');
  useStore.setState({ layoutParams: { ...S().layoutParams, mode: 'totem', count: 333 } });
  press('rails');
  assert.deepEqual(
    [S().layoutParams.count, S().layoutParams.fillShape],
    [333, 'geo_square_01'],
    'a TOTEM that came another way gives nothing back',
  );
  press('totem');
  assert.equal(S().layoutParams.count, 640, 'nor does it spoil the setup');
  fresh();
  press('totem', false);
  const mix = S().voiceMix;
  for (const other of [
    { ...mix, auto: false },
    { ...mix, to: { ...mix.to, paletteId: 'bone' } },
  ]) {
    fresh();
    useStore.setState({ voiceMix: other });
    press('rails');
    asStarted('rails', 'a MIX held by hand, or toward a whole voice, has not arrived');
  }
  fresh();
  S().rerollStubMode('totem');
  assert.ok(S().layoutParams.mode === 'totem' && S().layoutParams.count >= 480);
  S().rerollStubMode('grid');
  assert.deepEqual(S().layoutParams.scale, DEFAULT_LAYOUT_PARAMS.scale);
  assert.ok(!('layoutBefore' in S().layoutParams) && !('layoutBefore' in DEFAULT_LAYOUT_PARAMS));
  assert.ok(!('layoutBefore' in normalizeLayoutParams({ mode: 'grid', layoutBefore: { count: 1 } })));
  assert.deepEqual(normalizeLayoutParams({ mode: 'totem', layoutBefore: { count: 9, x: 1 } }).layoutBefore, {
    count: 9,
  });
  const dealt = VOICE_DECK.find((v) => v.id === 'totem').def.params;
  assert.deepEqual(
    [dealt.count, dealt.scale],
    [TOTEM_SETUP.count, TOTEM_SETUP.scale],
    'dealt or pressed, the same field',
  );
  ok("the tile stands in BLOOM's place, brings its own settings and takes them away again");
}
assert.ok(TOTEM_MARGIN > 0.05);
console.log(`totem.selfcheck: ${n} checks passed`);
