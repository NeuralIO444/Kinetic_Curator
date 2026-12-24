// growLaw.selfcheck.mjs — GROW and WAVE (the asset library plan, step 3): line marks draw themselves on arrival and on the
// big musical moments, breathe at the ends in between, and carry a slow wave.
// Run: node src/gl/growLaw.selfcheck.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GROW_IDS, GROW_MARKS, isGrowMark } from '../data/growMarks.mjs';
import { ASSETS } from '../data/assets/index.js';
import { PARAM_REST, DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { blendItems } from '../engine/kernel/itemMorph.mjs';
import { GROW_FAR, GROW_MAP_SIZE, growMap, growPieces } from './growMap.mjs';
import { growMapOf, warmGrowMaps } from './growStore.mjs';
import {
  GROW_LAW,
  GROW_PHRASE,
  GROW_ROWS,
  waveNow,
  WAVE_BEATS,
  createGrowHits,
  HIT_BEATS,
  growCell,
  growFrame,
  grownAt,
  growWords,
} from './growLaw.mjs';
import { LIVE_MARK_LAW, markSeed } from './markSeed.mjs';
import { MOTION_SEC_PER_BEAT } from './frameClock.mjs';
import { packInstanceData, INSTANCE_STRIDE } from './renderer.mjs';
import { buildSceneContract } from './sceneContract.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  ok ${name}`);
};
const art = (id) => ASSETS.find((a) => a.id === id).svg;
const at = (map, x, y) => {
  const c = Math.floor((x / 100) * GROW_MAP_SIZE);
  const r = Math.floor((y / 100) * GROW_MAP_SIZE);
  return [map[(r * GROW_MAP_SIZE + c) * 2], map[(r * GROW_MAP_SIZE + c) * 2 + 1]];
};
const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

// ── the map ─────────────────────────────────────────────────────────────────────────────────────────────────────────
ok('every listed mark exists and has a map from first to last, made the same twice', () => {
  for (const id of GROW_IDS) {
    const map = growMap(art(id), GROW_MARKS[id]);
    assert.ok(map, id);
    const when = map.filter((_, i) => i % 2 === 0);
    assert.ok(Math.min(...when) >= 0 && Math.max(...when) > 0.97 && Math.max(...when) <= 1, `${id}: 0..1`);
    assert.deepEqual(map, growMap(art(id), GROW_MARKS[id]), id);
  }
});
ok('a squiggle is drawn along its length, and knows how far its free end is', () => {
  const map = growMap(art('line_squiggle_01'));
  const [a, b, c] = [at(map, 7, 49), at(map, 48, 65), at(map, 89, 50)];
  assert.ok(a[0] < 0.05 && b[0] > 0.4 && b[0] < 0.6 && c[0] > 0.95, `${a[0]} ${b[0]} ${c[0]}`);
  assert.ok(c[1] < 4 && a[1] > 100);
});
ok('hatching goes line by line', () => {
  const p = growPieces(art('line_hatch_01'), GROW_MARKS.line_hatch_01);
  assert.equal(p.length, 10);
  for (let i = 1; i < 10; i++) assert.ok(p[i].start > p[i - 1].start && p[i].start < p[i - 1].start + p[i - 1].dur);
});
ok('a vine opens its berries as the line reaches them', () => {
  const [line, ...berries] = growPieces(art('flora_vine_01'));
  assert.equal(berries.length, 3);
  let last = 0;
  for (const b of berries) {
    assert.ok(b.start > last && b.start < line.dur, `${b.start}`);
    last = b.start;
  }
});
ok('bio 2 grows from the middle and its end circles open last', () => {
  const map = growMap(art('bio02'));
  assert.ok(at(map, 50, 50)[0] < 0.1);
  assert.ok(at(map, 66.5, 65)[0] > 0.35 && at(map, 71.5, 65)[0] > at(map, 58, 52)[0]);
});
ok('bio 3 draws its three traces from one corner, each box when its trace gets there', () => {
  const p = growPieces(art('bio03'));
  const traces = p.filter((x) => x.open);
  const rest = p.filter((x) => !x.open);
  assert.deepEqual(
    traces.map((t) => t.start),
    [0, 0, 0],
  );
  assert.equal(rest.length, 6);
  for (const b of rest)
    assert.ok(
      traces.some((t) => Math.abs(t.dur - b.start) < 1),
      `${b.start}`,
    );
});
ok('junk has no map, and every mark has its own place in the texture', () => {
  assert.equal(growMap('<svg></svg>'), null);
  assert.equal(growMap(null), null);
  assert.equal(growCell('org_blob_01'), null);
  assert.equal(new Set(GROW_IDS.map((i) => growCell(i).join())).size, GROW_IDS.length);
  for (const i of GROW_IDS) assert.ok(growCell(i)[1] < 1 && GROW_ROWS >= 1);
});

// ── when ────────────────────────────────────────────────────────────────────────────────────────────────────────────
const seeds = Array.from({ length: 300 }, (_, i) => (i + 0.5) / 300);
ok('whole at rest; at the top of each phrase about a third redraw, and everyone has a turn within three', () => {
  for (const s of seeds) for (const b of [0, 3, 20, 31.9, 45]) assert.equal(grownAt(b, s, 1), 1);
  const movers = (phrase, a = 1) =>
    seeds.filter((s) => {
      for (let b = 0; b < 8; b += 0.25) if (grownAt(phrase * GROW_PHRASE + b, s, a) < 0.05) return true;
      return false;
    });
  const all = new Set();
  for (const p of [1, 2, 3]) {
    const m = movers(p);
    assert.ok(m.length > 70 && m.length < 130, `${m.length} of 300`);
    m.forEach((s) => all.add(s));
  }
  assert.equal(all.size, 300);
  assert.ok(movers(1, 2).length > 170, 'the dial over 100% lets more join');
});
ok('a big moment redraws every mark once, in a ripple, and settles whole', () => {
  const low = seeds.map((s) => Math.min(...Array.from({ length: 80 }, (_, i) => grownAt(40 + i * 0.05, s, 1, 40))));
  assert.ok(low.every((v) => v < 0.05));
  assert.ok(seeds.every((s) => grownAt(44.01, s, 1, 40) === 1));
  const starts = seeds.map((s) =>
    Array.from({ length: 40 }, (_, i) => i * 0.05).find((b) => grownAt(40 + b, s, 1, 40) < 1),
  );
  assert.ok(Math.max(...starts) - Math.min(...starts) > 0.7, 'not all at once');
});
ok('nothing jumps: a frame at 60 a second and 180 BPM never moves the pen by more than a tenth or so', () => {
  const step = 180 / 60 / 60;
  let most = 0;
  for (const s of seeds.filter((_, i) => i % 7 === 0))
    for (const a of [0.5, 1, 2])
      for (let b = 60; b < 76; b += step)
        most = Math.max(most, Math.abs(grownAt(b + step, s, a, 70) - grownAt(b, s, a, 70)));
  assert.ok(most < 0.16, `${most}`);
});
ok('both dials at zero hand the marks back as they were', () => {
  assert.equal(growFrame({ kinemeTime: 40, grow: 0, wave: 0 }), null);
  assert.ok(growFrame({ kinemeTime: 40, grow: 0, wave: 1 }) && growFrame({ kinemeTime: 40, grow: 1, wave: 0 }));
});
ok('a take entered in the middle of a big moment draws it as it played', () => {
  const since = 1.5; // recorded with the frame, so no history is needed
  for (const s of seeds) assert.equal(grownAt(41.5, s, 1, 41.5 - since), grownAt(41.5, s, 1, 40));
  assert.ok(
    seeds.every((s) => grownAt(40 + HIT_BEATS, s, 1, 40) === 1),
    'over when it is no longer recorded',
  );
});
ok('the dial at zero never draws or pulls back, and half goes half way', () => {
  for (const s of seeds) for (let b = 30; b < 45; b += 0.5) assert.equal(grownAt(b, s, 0, 40), 1);
  const low = Math.min(...Array.from({ length: 80 }, (_, i) => grownAt(40 + i * 0.05, 0.4, 0.5, 40)));
  assert.ok(low > 0.45 && low < 0.55, `${low}`);
});
ok('a big moment is noticed once, not again within four bars, and a restart forgets it', () => {
  const h = createGrowHits();
  assert.equal(h.step(0, 0), null);
  assert.equal(h.step(0.6, 10), 10);
  assert.equal(h.step(1, 11), 10);
  assert.equal(h.step(0, 14), 10);
  assert.equal(h.step(0.9, 18), 10, 'too soon');
  h.step(0, 24);
  assert.equal(h.step(0.9, 30), 30);
  assert.equal(h.step(0, 1), null);
});
ok('a loop closes, with no redraw inside it; a still is whole', () => {
  const loop = (p) => growFrame({ kinemeTime: 40, loop: { p, sec: 4 }, hit: 3 });
  assert.equal(loop(0).turn, loop(1).turn);
  assert.notEqual(loop(0.4).turn, loop(0).turn);
  assert.equal(loop(0.5).beats, undefined);
  const still = growFrame({ kinemeTime: 40, whole: true });
  assert.equal(still.beats, undefined);
  const turn = (b) => growFrame({ kinemeTime: b * MOTION_SEC_PER_BEAT }).turn;
  assert.equal(turn(3), turn(3 + WAVE_BEATS));
});

// ── arriving and leaving ────────────────────────────────────────────────────────────────────────────────────────────
const item = (assetId, i) => ({ assetId, key: `k${i}`, x: 100 * i, y: 50, scale: 1, rotation: 0, alpha: 100 });
ok(
  'a line mark that arrives is drawn in at full size, one that leaves is pulled back; the others pop and fade as before',
  () => {
    const vine = [item('flora_vine_01', 1)];
    const plan = null;
    const seen = [];
    for (let t = 0.02; t < 1; t += 0.02) {
      const [o] = blendItems([], vine, t, plan, GROW_LAW, null, true);
      assert.equal(o.scale, 1);
      assert.equal(o.alpha, 100);
      seen.push(o.grow);
    }
    assert.ok(seen[0] < 0.05 && seen.at(-1) > 0.97);
    for (let i = 1; i < seen.length; i++) assert.ok(seen[i] >= seen[i - 1]);
    const [gone] = blendItems(vine, [], 0.95, plan, GROW_LAW, null, true);
    assert.ok(gone.grow < 0.05 && gone.scale === 1);
    const dot = [item('dot_field_01', 1)];
    assert.deepEqual(blendItems([], dot, 0.4, plan, 3, null, true), blendItems([], dot, 0.4, plan, 2));
    assert.equal(blendItems([], vine, 0.4, plan, 2)[0].grow, undefined, 'an older take arrives as it did');
  },
);

// ── the pack ────────────────────────────────────────────────────────────────────────────────────────────────────────
const cell = { u0: 0, v0: 0, u1: 1, v1: 1 };
const cells = Object.fromEntries([...GROW_IDS, 'dot_field_01'].map((i) => [i, cell]));
const inst = (asset, more = {}) => ({
  asset,
  layer: 'L',
  key: 'a',
  x: 0,
  y: 0,
  scaleX: 1,
  scaleY: 1,
  rotation: 0,
  opacity: 1,
  tint: '#000000',
  accent: '#ff0000',
  ...more,
});
const frame = (more = {}) => ({ motionTime: 1.3, shed: false, ownSeeds: true, growCell, ...more });
const grow = growFrame({ kinemeTime: 1.3 });
ok('a listed mark packs its words in the engraving block; without the frame block it packs what it always did', () => {
  const o = 29;
  const d = packInstanceData([inst('flora_vine_01', { grow: 0.4 })], cells, 1, frame({ grow }));
  assert.equal(d.length, INSTANCE_STRIDE);
  assert.equal(d[o + 12], -1);
  assert.ok(Math.abs(d[o + 13] - 0.4) < 1e-6);
  assert.equal(d[o + 15], 1, 'rooted');
  const plain = packInstanceData([inst('flora_vine_01')], cells, 1, frame());
  assert.ok(plain.slice(o, o + 16).every((v) => v === 0));
  const dot = packInstanceData([inst('org_blob_01')], cells, 1, frame({ grow }));
  assert.ok(dot.slice(o, o + 16).every((v) => v === 0));
  const eng = Array.from({ length: 16 }, () => 2);
  assert.equal(
    packInstanceData([inst('bio02', { engrave: eng })], cells, 1, frame({ grow }))[o + 12],
    2,
    'engraving wins',
  );
});
ok('a squiggle holds one drawing and waves, also under a world that boils its lines', () => {
  const u = (f, t) => packInstanceData([inst('line_squiggle_01')], cells, 1, frame({ ...f, motionTime: t }))[6];
  assert.equal(new Set([0, 0.5, 1, 1.5, 2].map((t) => u({ grow }, t))).size, 1);
  assert.ok(new Set([0, 0.5, 1, 1.5, 2].map((t) => u({}, t))).size > 1, 'older takes step as they did');
  assert.equal(new Set([0, 0.5, 1, 1.5, 2].map((t) => u({ grow, boilFps: 8 }, t))).size, 1);
});
ok('a piece of a cut-up mark reads its own part of the map and does not wave', () => {
  const w = growWords(inst('flora_vine_01'), 0.3, grow, growCell('flora_vine_01'), {
    px: 30,
    py: 40,
    sx: 0.2,
    sy: 0.3,
  });
  assert.deepEqual(w.slice(4, 8), [30, 40, 0.2, 0.3]);
  assert.equal(w[8], 0);
});
ok('its built-in piece motions step aside, the ones the artist set stay', () => {
  const doc = (more) =>
    buildSceneContract({
      doc: { seed: 1, kinemeTime: 1, ...more },
      resolvedLayers: [
        { id: 'A', isFx: false, items: [{ ...item('line_hatch_01', 1), color: '#000000', accent: '#ff0000' }] },
      ],
    }).regionAnim?.assets?.line_hatch_01;
  assert.ok(doc({}));
  assert.equal(doc({ selfDraw: GROW_LAW }), undefined);
  const [id] = Object.keys(doc({}));
  assert.ok(doc({ selfDraw: GROW_LAW, regionKinemes: { line_hatch_01: { [id]: 'bob' } } }));
});

ok('a still is not caught mid-breath, a loop breathes', () => {
  const words = (f) => growWords(inst('line_squiggle_01'), 0.4, f, growCell('line_squiggle_01'));
  const still = words(growFrame({ kinemeTime: 40, whole: true }));
  assert.deepEqual([still[13], still[14]], [1, 0]);
  assert.ok(words(growFrame({ kinemeTime: 40, loop: { p: 0.3, sec: 4 } }))[14] > 0);
});

ok('the other families begin under mark law 4: an older take draws them as it did', () => {
  assert.ok(isGrowMark('bio02', 3) && !isGrowMark('flora_palm_01', 3) && isGrowMark('flora_palm_01', 4));
  const words = (law) => growWords(inst('rad_rings_02'), 0.3, { ...grow, law }, growCell('rad_rings_02'));
  assert.equal(words(3), null);
  assert.ok(words(4)[11] > 0, 'dashed rings swing');
  assert.equal(words(4)[12], -1);
  assert.ok(
    growWords(inst('rad_target_01'), 0.3, { ...grow, law: 4 }, growCell('rad_target_01'))[12] < -1,
    'a target breathes',
  );
  assert.equal(growWords(inst('rad_rings_02'), 0.3, { ...grow, law: 4, wave: 0 }, growCell('rad_rings_02'))[11], 0);
  const palm = [item('flora_palm_01', 1)];
  assert.equal(blendItems([], palm, 0.3, null, 3, null, true)[0].grow, undefined);
  assert.ok(blendItems([], palm, 0.3, null, 4, null, true)[0].grow < 1);
  assert.ok(src('./liveLoop.mjs').includes('selfDraw: growNow ? growNow.law : 0,'));
});
ok('plants grow from the root, petals open around the middle, rings and dots come one by one', () => {
  const map = (id) => growMap(art(id), GROW_MARKS[id]);
  const palm = map('flora_palm_01');
  assert.ok(at(palm, 50, 88)[0] < 0.05 && at(palm, 50, 16)[0] > at(palm, 50, 60)[0], 'the trunk rises');
  assert.ok(at(palm, 32, 22)[0] > at(palm, 22, 58)[0], 'the top leaves come last');
  const flower = map('flora_flower_02');
  assert.ok(at(flower, 50, 50)[0] < 0.2, 'the middle first');
  assert.ok(at(flower, 50, 38)[0] < at(flower, 50, 6)[0], 'a petal opens from the middle outward');
  assert.ok(at(flower, 74, 36)[0] < at(flower, 26, 36)[0], 'clockwise');
  const rings = growPieces(art('rad_rings_01'), GROW_MARKS.rad_rings_01).filter((p) => !p.ring);
  assert.deepEqual(
    rings.map((p) => Math.round(p.dur / 2 / Math.PI)),
    [14, 24, 34, 44],
    'from the middle out',
  );
  const dots = growPieces(art('dot_field_01'), GROW_MARKS.dot_field_01).map((p) => p.mid[0]);
  assert.deepEqual(
    dots,
    [...dots].sort((a, b) => a - b),
    'left to right',
  );
});

ok('the maps are made one per idle moment, each once, and an older take makes none', () => {
  const queue = [];
  warmGrowMaps(null); // no idle moments here: made when drawn
  warmGrowMaps((fn) => queue.push(fn));
  warmGrowMaps((fn) => queue.push(fn));
  let turns = 0;
  while (queue.length) {
    queue.shift()();
    turns++;
  }
  assert.equal(turns, GROW_IDS.length + 1);
  assert.equal(growMapOf('bio02'), growMapOf('bio02'));
  assert.equal(growMapOf('toString'), null);
  const asked = [];
  const pack = (law) =>
    packInstanceData([inst('rad_rings_02')], cells, 1, {
      ...frame(),
      grow: { ...growFrame({ kinemeTime: 1 }), law },
      growCell: (id) => (asked.push(id), growCell(id)),
    });
  pack(3);
  assert.deepEqual(asked, []);
  pack(4);
  assert.deepEqual(asked, ['rad_rings_02']);
});

ok('a symbol written in a font has lines that stand in for it, and begins under mark law 5', () => {
  for (const id of ['stamp_glyph_01', 'stamp_glyph_02', 'stamp_arrow_01']) {
    const { art: lines, ...rest } = GROW_MARKS[id];
    assert.equal(growMap(art(id), rest), null, 'nothing to walk in the font');
    assert.ok(growMap(art(id), { ...rest, art: lines }));
    assert.ok(isGrowMark(id, 5) && !isGrowMark(id, 4));
  }
  const arrow = growMap(art('stamp_arrow_01'), GROW_MARKS.stamp_arrow_01);
  assert.ok(at(arrow, 32, 57)[0] < at(arrow, 60, 48)[0], 'the shaft, then the head');
});

ok('a redrawn mark sways sideways from its root, and a thick body still fills', () => {
  const vine = growWords(inst('flora_vine_01_r'), 0.3, grow, growCell('flora_vine_01_r'));
  assert.equal(vine[15], 3, 'rooted and sideways');
  assert.ok(src('./shaders.mjs').includes('float gside = step(1.5, v_engP.w);'));
  const late = (id, x, y) => at(growMap(art(id), GROW_MARKS[id]), x, y)[0];
  assert.ok(late('flora_vine_01_r', 12, 76) < late('flora_vine_01_r', 60, 40), 'from the root up');
  assert.ok(late('mrk_moon_01_r', 60, 12) < late('mrk_moon_01_r', 80, 74), 'a crescent goes round, tip to tip');
});

ok('LOIS’s cut settles the wave of the marks that stay, and a take from before it swings as it did', () => {
  assert.equal(waveNow(1, 0, 5), 1);
  assert.ok(Math.abs(waveNow(1.5, 1, 5) - 0.5) < 1e-9);
  assert.equal(waveNow(1, 1.09, 5), waveNow(1, 1, 5), 'the swing past the end changes nothing');
  assert.equal(waveNow(1, -0.07, 5), 1);
  assert.equal(waveNow(1, 1, 4), 1);
  assert.ok(src('./liveLoop.mjs').includes('waveNow(markWave, s.lockedParams?.markWave ? 0 : stageClear,'));
});

// ── the wiring ──────────────────────────────────────────────────────────────────────────────────────────────────────
ok('the live law has it, the dials rest at 1 and have no default, and the loop and the resolver read them', () => {
  assert.ok(LIVE_MARK_LAW >= GROW_LAW);
  for (const k of ['markGrow', 'markWave']) {
    assert.equal(PARAM_REST[k], 1);
    assert.equal(DEFAULT_LAYOUT_PARAMS[k], undefined);
  }
  const loop = src('./liveLoop.mjs');
  assert.ok(loop.includes('(s.markLaw ?? LIVE_MARK_LAW) >= GROW_LAW && !stillRun'));
  assert.ok(loop.includes('if (growNow) contract.grow = growNow;'));
  assert.ok(src('./liveResolve.mjs').includes('growsIn(input)'));
  assert.ok(loop.includes('whole: chosen && !clockRec.loop && takeFrame() === null'), 'a RENDER MOVIE loop breathes');
  assert.ok(loop.includes('{ growSince }') && src('./playback.mjs').includes('out.growSince = rec.growSince;'));
  assert.ok(
    src('./playback.mjs').includes('out.markClock = markClockOf(rec.frameClock, rec.choreo);'),
    'a take plays on its own bar',
  );
  assert.equal(loop.split('kinemeTime: markClock,').length, 3, 'GROW and COUNT both read it');
  assert.ok(markSeed(inst('bio02')) > 0 && isGrowMark('bio02') && !isGrowMark('toString'));
  assert.equal(GROW_FAR, 100);
});

console.log(`growLaw.selfcheck: ${n} checks passed`);
