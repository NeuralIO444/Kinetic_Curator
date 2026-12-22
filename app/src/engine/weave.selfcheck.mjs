// weave.selfcheck.mjs — WEAVE WV1 to WV4 (#2899 to #2902, spec docs/design/weave-spec.md §4).
//
//   A deal     no pass in phrase 0 or a morph phrase; neighbours part; one strand never weaves; a lock stays home.
//   B home     every mark home at both ends of the phrase, for every style's record and both starts.
//   C bands    LEAD, TYPE and FLOOR never move; nothing crosses LEAD or goes under FLOOR; one band at most.
//   D textile  at the height of a pass one strand's marks stand over the other's; mirror copies keep together.
//   E smooth   the order changes a few neighbours at a time, never the whole stage in a frame.
//   F TASTE    clutter and hierarchy; a failed pass takes one notch off, clean ones give it back.
//   G stage    the QUEEN's late start, the shed slide, the snapshot; same in, same out.
//   H live     law 9 weaves on the resolver and moves only the order; law 8, draw law 0 and overprint do not; the shed.
import assert from 'node:assert/strict';
import {
  createWeave,
  morphOut,
  scoreWeave,
  weaveDeal,
  weaveEnvelope,
  weaveLines,
  weaveOrder,
  weaveShifts,
  weaveSlot,
  weaveStrands,
  WEAVE_AMOUNT_MIN,
  WEAVE_HOME_MARGIN_BEATS,
} from './weave.mjs';
import { bandOf, BANDS } from './drawBands.mjs';
import { PHRASE_BEATS, stylePoolId, rolePoolId, WEAVE_GARDEN_LAW, LIVE_GARDEN_LAW } from './garden.js';
import { CANON_BEHAVES } from '../data/canon/garden.js';
import { CANON_STYLE_IDS } from '../data/canon/styles.js';
import { createLiveResolver } from '../gl/liveResolve.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { gardenShedInput } from './gardenShed.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const W = 1600;
const H = 1000;
const styleOf = (it) => it.style;
/** A stage in band order: a floor, marks of two styles alternating, a whisper poem, two supporting heroes, a lead. */
const mark = (i, style) => ({
  key: `m${i}`,
  style,
  x: 100 + ((i * 377) % 1400),
  y: 80 + ((i * 211) % 840),
  scale: 0.6 + (i % 5) * 0.2,
});
const MARKS = Array.from({ length: 40 }, (_, i) => mark(i, i % 2 ? 'grunge' : 'swiss'));
const STAGE = [
  { key: 'f0', band: 'floor', style: 'swiss', x: 800, y: 500, scale: 3 },
  ...MARKS,
  ...Array.from({ length: 6 }, (_, i) => ({ key: `field-${i}`, style: 'swiss', x: 500 + i * 100, y: 500, scale: 0.6 })),
  { key: 'h1', castSlot: 'h1', style: 'swiss', x: 400, y: 300, scale: 2 },
  { key: 'h2', castSlot: 'h2', style: 'grunge', x: 1200, y: 700, scale: 2 },
  { key: 'h0', castSlot: 'h0', castLead: true, style: 'grunge', x: 800, y: 500, scale: 4 },
];
const SEED = 42;
const phraseOf = (seed, from = 1) => {
  for (let p = from; p < from + 40; p++) if (!morphOut(seed, p)) return p;
  return -1;
};
const P = phraseOf(SEED);
const at = (into, extra = {}) => ({ t: P * PHRASE_BEATS + into, seed: SEED, W, H, styleOf, start: 0, ...extra });
const order = (items, o) => {
  const s = weaveShifts(items, o);
  return s ? weaveOrder(items, (_, i) => s[i], o.ctx) : items;
};

ok('A deal: phrase 0, a morph phrase and one strand never weave; neighbours part; a lock stays home', () => {
  const ids = ['swiss', 'grunge', 'op', 'marks'].map(stylePoolId);
  let rested = 0;
  const first = new Set();
  for (let seed = 1; seed < 60; seed++)
    for (let p = 0; p < 12; p++) {
      const d = weaveDeal(seed, p, ids);
      if (p === 0 || morphOut(seed, p)) {
        assert.equal(d, null);
        continue;
      }
      const signs = ids.filter((id) => d.signs[id]).map((id) => d.signs[id]);
      assert.ok(signs.length >= 2 && signs.every((s, i) => i === 0 || s === -signs[i - 1]), 'over, under, over');
      assert.ok(d.amount >= WEAVE_AMOUNT_MIN && d.amount <= 1);
      if (signs.length < ids.length) rested++;
      first.add(signs[0]);
      assert.deepEqual(weaveDeal(seed, p, ids), d);
      const held = weaveDeal(seed, p, ids, [ids[1]]);
      assert.ok(held && !(ids[1] in held.signs));
    }
  assert.ok(rested > 0 && first.size === 2, 'the deal varies');
  assert.equal(weaveDeal(SEED, P, [ids[0]]), null);
  assert.equal(weaveDeal(SEED, P, ids.slice(0, 2), [ids[0]]), null);
  // strands: styles when there are two, else the cast roles
  assert.deepEqual(weaveStrands(STAGE, styleOf).ids, ['swiss', 'grunge'].map(stylePoolId));
  const oneStyle = STAGE.map((it) => ({ ...it, style: 'op' }));
  assert.deepEqual(weaveStrands(oneStyle, styleOf).ids, ['supporting', 'ground'].map(rolePoolId));
  assert.equal(
    weaveShifts(
      MARKS.map((it) => ({ ...it, style: 'op' })),
      at(8),
    ),
    null,
    'nothing to cross',
  );
});

ok('B home: every record, both starts, home at the ends of the phrase, up in the middle', () => {
  for (const style of CANON_STYLE_IDS) {
    const { weave } = CANON_BEHAVES[style].find((r) => r.family === 'weave');
    for (const start of [0, 4])
      for (const d of [0, 0.31, 0.77, 1]) {
        const e = (into) => weaveEnvelope(into, start, weaveSlot(d, weave.spanBeats), weave);
        assert.equal(e(0), 0);
        assert.equal(e(start), 0);
        assert.equal(e(PHRASE_BEATS - WEAVE_HOME_MARGIN_BEATS), 0, `${style} home`);
        let top = 0;
        let last = 0;
        for (let b = 0; b <= PHRASE_BEATS; b += 1 / 32) {
          const v = e(b);
          assert.ok(v >= 0 && v <= 1);
          assert.ok(Math.abs(v - last) < 0.07, `${style} slides (${v - last})`);
          last = v;
          top = Math.max(top, v);
        }
        assert.equal(top, 1, `${style} from beat ${start} crosses all the way`);
      }
  }
  // the slots are 16ths and join softly: no jump as a mark drifts across an edge
  assert.equal(weaveSlot(0, 4), 0);
  assert.equal(weaveSlot(1, 4), 4);
  assert.equal(weaveSlot(0.03, 4), 0);
  for (let d = 0; d < 1; d += 0.0005) assert.ok(Math.abs(weaveSlot(d + 0.0005, 4) - weaveSlot(d, 4)) < 0.02);
  assert.equal(order(STAGE, at(0)), STAGE);
  assert.equal(order(STAGE, at(PHRASE_BEATS - 1)), STAGE);
  assert.equal(order(STAGE, at(PHRASE_BEATS - 0.01)), STAGE);
});

ok('C bands: LEAD, TYPE and FLOOR hold; nothing crosses LEAD or goes under FLOOR', () => {
  for (let into = 0; into < PHRASE_BEATS; into += 0.25) {
    const out = order(STAGE, at(into));
    assert.equal(out.length, STAGE.length);
    assert.equal(new Set(out).size, STAGE.length, 'a permutation');
    assert.equal(out[0].key, 'f0');
    assert.equal(out.at(-1).key, 'h0');
    const type = out.filter((it) => bandOf(it) === 'type').map((it) => it.key);
    assert.deepEqual(type, ['field-0', 'field-1', 'field-2', 'field-3', 'field-4', 'field-5']);
  }
  const s = weaveShifts(STAGE, at(8));
  STAGE.forEach((it, i) => {
    if (!['marks', 'heroes'].includes(bandOf(it))) assert.equal(s[i], 0, it.key);
    assert.ok(Math.abs(s[i]) <= 1);
  });
  // a poem that leads is the lead: no mark reaches it
  const poem = STAGE.filter((it) => !it.castLead);
  const lead = [...poem.filter((it) => bandOf(it) !== 'type'), ...poem.filter((it) => bandOf(it) === 'type')];
  const ctx = { poemLeads: true };
  const out = order(lead, at(8, { ctx }));
  assert.ok(out.slice(-6).every((it) => it.key.startsWith('field-')));
  // full shifts, the wrong way too: the clamp holds
  const far = weaveOrder(STAGE, (it) => (it.style === 'swiss' ? 5 : -5));
  assert.equal(far[0].key, 'f0');
  assert.equal(far.at(-1).key, 'h0');
  // an item seated above its band (a moth, a copy Life bore) keeps its seat
  const late = [...STAGE, { key: 'moth', x: 0, y: 0, scale: 1, weave: -1 }];
  assert.equal(weaveOrder(late, (it) => (it.style === 'swiss' ? 1 : it.weave || 0)).at(-1).key, 'moth');
});

ok('D textile: at the height one strand stands over the other; mirror copies keep together', () => {
  const s = weaveShifts(MARKS, at(8));
  assert.ok(s.some((v) => v > 0.6) && s.some((v) => v < -0.6));
  const out = weaveOrder(MARKS, (_, i) => s[i]);
  const up = MARKS[s.findIndex((v) => v > 0)].style;
  const mean = (st) => {
    const at2 = out.map((it, i) => [it.style, i]).filter(([x]) => x === st);
    return at2.reduce((a, [, i]) => a + i, 0) / at2.length;
  };
  const down = up === 'swiss' ? 'grunge' : 'swiss';
  assert.ok(mean(up) - mean(down) > MARKS.length * 0.35, `parted by ${mean(up) - mean(down)} places`);
  const mirrored = MARKS.flatMap((it) => [it, { ...it, key: `${it.key}-mx`, x: W - it.x }]);
  for (let into = 0; into < PHRASE_BEATS; into += 0.5) {
    const o = order(mirrored, at(into)).map((x) => x.key);
    for (const it of MARKS)
      assert.equal(o[o.indexOf(it.key) + 1], `${it.key}-mx`, `W3: a copy paints right after its original (at ${into})`);
  }
  // a construct's pieces, and its mirrored twin's, cross as one mark: nothing paints between a head and its torso
  const PARTS = ['head', 'torso', 'legs'];
  const pieces = mirrored.flatMap((it, i) =>
    i % 6 < 2 ? PARTS.map((part) => ({ ...it, key: `${it.key}#${part}` })) : [it],
  );
  const whole = mirrored.findIndex((_, i) => i % 6 === 0);
  for (let into = 0; into < PHRASE_BEATS; into += 0.5) {
    const sh = weaveShifts(mirrored, at(into));
    const by = new Map(mirrored.map((it, i) => [it.key, sh ? sh[i] : 0]));
    const o = weaveOrder(pieces, (x) => by.get(x.key.split('#')[0])).map((x) => x.key);
    const k = mirrored[whole].key;
    const want = [k, `${k}-mx`].flatMap((key) => PARTS.map((part) => `${key}#${part}`));
    assert.deepEqual(o.slice(o.indexOf(want[0]), o.indexOf(want[0]) + want.length), want, `pieces together at ${into}`);
  }
});

ok('E smooth: at 60 fps the order never turns over in one frame', () => {
  const dt = 1 / 30; // beats a frame at 120 BPM
  let prev = null;
  let worst = 0;
  for (let into = 0; into < PHRASE_BEATS; into += dt) {
    const rank = new Map(order(STAGE, at(into)).map((it, i) => [it.key, i]));
    if (prev) for (const [k, i] of rank) worst = Math.max(worst, Math.abs(i - prev.get(k)));
    prev = rank;
  }
  assert.ok(
    worst > 0 && worst <= STAGE.length / 5,
    `the farthest any mark steps in a frame: ${worst} of ${STAGE.length} places`,
  );
});

ok('F TASTE: covered letters are clutter, a covered hero is hierarchy; damp down, then back', () => {
  const letters = Array.from({ length: 4 }, (_, i) => ({ key: `field-${i}`, x: 100 + i * 200, y: 500, scale: 0.5 }));
  const over = letters.map((l, i) => ({ key: `c${i}`, x: l.x, y: l.y, scale: 1, style: 'swiss' }));
  const aside = letters.map((l, i) => ({ key: `a${i}`, x: l.x, y: 100, scale: 1, style: 'grunge' }));
  const items = [...aside, ...over, ...letters]; // one band up: the top marks of the band clear the lowest letters
  const lift = items.map((it) => (it.style === 'swiss' ? 1 : it.style === 'grunge' ? -1 : 0));
  const bad = scoreWeave(items, lift);
  assert.ok(bad.fails.includes('clutter'), JSON.stringify(bad));
  assert.equal(
    scoreWeave(
      items,
      lift.map((v) => -v),
    ).pass,
    true,
    'the marks beside the poem may rise',
  );
  assert.equal(
    scoreWeave(
      items,
      lift.map(() => 0),
    ).pass,
    true,
    'home is clean',
  );
  const hero = { key: 'h1', castSlot: 'h1', x: 300, y: 300, scale: 1 };
  const m = { key: 'm', x: 300, y: 300, scale: 2 };
  assert.deepEqual(scoreWeave([{ ...m, key: 'm0', x: 900 }, m, hero], [0, 1, -1]).fails, ['hierarchy']);

  // the stage: a failing layer steps down a notch a phrase to the floor, and a clean one climbs back
  const w = createWeave();
  const style2 = (it) => it.style;
  const level = () => w.readout().layers.L.notch;
  const play = (list, p) => {
    w.frame({ t: p * PHRASE_BEATS + 1 });
    w.shifts('L', list, { t: p * PHRASE_BEATS + 1, seed: 7, W: 800, H: 1000, styleOf: style2 });
  };
  const pairs = [...over, ...over.map((o, i) => ({ ...o, key: `d${i}`, style: 'grunge' }))];
  const crowd = [...pairs, ...pairs.map((o) => ({ ...o, key: `${o.key}b` })), ...letters];
  const seen = [];
  for (let p = 1; p < 9; p++) {
    play(crowd, p);
    seen.push(level());
  }
  assert.ok(Math.max(...seen) >= 2 && Math.max(...seen) <= 3, `it damps: ${seen}`);
  const calm = MARKS;
  for (let p = 9; p < 13; p++) play(calm, p);
  assert.equal(level(), 0, 'and recovers');
});

ok('G stage: a pushing room starts a bar late; the shed slides home; the snapshot replays', () => {
  const o = (t) => ({ t, seed: SEED, W, H, styleOf });
  const t0 = P * PHRASE_BEATS;
  const run = (w, from, to, extra = () => ({})) => {
    const out = [];
    for (let t = from; t < to; t += 1 / 30) {
      w.frame({ t, ...extra(t) });
      out.push(w.shifts('L', STAGE, o(t)));
    }
    return out;
  };
  const begins = (list) => list.findIndex((s) => s) / 30;
  const hit = { accents: [{ n: 0, beat: 9.5, kind: 'hit' }], now: 10 };
  const line = { accents: [{ n: 0, beat: 10, kind: 'downbeat' }], now: 10 };
  assert.ok(begins(run(createWeave(), t0, t0 + 15, () => ({ taps: line }))) < 0.5, 'on the downbeat');
  assert.ok(Math.abs(begins(run(createWeave(), t0, t0 + 15, () => ({ taps: hit }))) - 4) < 0.5, 'one bar late');
  // shed at the height: home within two beats, no frame jumps far, and it comes back
  const w = createWeave();
  run(w, t0, t0 + 7);
  const down = run(w, t0 + 7, t0 + 9.2, () => ({ off: true }));
  const big = (s) => (s ? Math.max(...s.map(Math.abs)) : 0);
  assert.ok(big(down[0]) > 0.6);
  assert.equal(big(down.at(-1)), 0);
  for (let i = 1; i < down.length; i++) assert.ok(Math.abs(big(down[i]) - big(down[i - 1])) < 0.08);
  // a restore mid-phrase plays on exactly
  const a = createWeave();
  run(a, t0 - 20, t0 + 5, () => ({ taps: hit }));
  const b = createWeave();
  b.restoreState(JSON.parse(JSON.stringify(a.snapshotState())));
  assert.deepEqual(run(a, t0 + 5, t0 + 30), run(b, t0 + 5, t0 + 30));
  assert.equal(createWeave().snapshotState(), null);
  // a layer that has gone is not carried past the phrase after it
  const g = createWeave();
  for (const [phrase, key] of [
    [4, 'gone'],
    [5, 'here'],
    [6, 'here'],
  ]) {
    g.frame({ t: phrase * PHRASE_BEATS });
    g.shifts(key, MARKS, at(0));
  }
  assert.deepEqual(Object.keys(g.snapshotState().layers), ['here']);
  // the DEV readout names the strands off home, the damp and the shed
  const r = createWeave();
  run(r, t0 - 1, t0 + 8);
  const lines = weaveLines(r.readout());
  assert.match(lines[0], /^beat 7\.\d\d of 16, pass from 0$/);
  assert.match(lines[1], /^L: swiss (over|under), grunge (over|under) · damp \d+%$/);
  run(r, t0 + 8, t0 + 9, () => ({ off: true }));
  assert.match(weaveLines(r.readout())[0], /shed \d+%$/);
  assert.deepEqual(weaveLines(null), ['off']);
});

const liveInput = (mb, params = {}) => ({
  layers: [{ id: 'lyr-a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 }],
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: 1234,
  paletteId: 'bone',
  paletteOverrides: null,
  userPalettes: [],
  layoutParams: {
    ...DEFAULT_LAYOUT_PARAMS,
    mode: 'random',
    count: 60,
    lifeDrift: 0,
    kinemeBreath: 0,
    kinemeDrift: 0,
    ...params,
  },
  caGrid: null,
  enabledAssets: null,
  assetWeightOverrides: {},
  customAssets: [],
  quality: 'balanced',
  lockedParams: {},
  batchPaused: false,
  focusSwap: false,
  loopTimeMs: mb * 500,
  dtSec: 1 / 60,
  perfClampOverride: null,
  perfTier1: false,
  assetThin: false,
  slowRender: false,
  scaleMul: 1,
  alphaBoost: 0,
  effectiveScale: [0.5, 1.5],
  effectiveAlpha: [20, 100],
  phraseWrapGen: 0,
  attractor: null,
  mixSeconds: 2,
  beatMs: 500,
  frameClock: { law: 1, beatPos: mb, motionBeats: mb, bpm: 120, rateStep: 1 },
});
ok('H live: law 9 crosses the strands and moves nothing else; law 8, draw law 0, overprint and the shed do not', () => {
  assert.equal(WEAVE_GARDEN_LAW, 9);
  assert.ok(LIVE_GARDEN_LAW >= WEAVE_GARDEN_LAW);
  const p = phraseOf(1234);
  const run = (opts, params = {}, extra = {}, into = 8) => {
    const r = createLiveResolver(opts);
    let items;
    for (let f = 0; f < 90; f++)
      items = r.resolveLayers({ ...liveInput(p * PHRASE_BEATS + into - 3 + f / 30, params), ...extra })[0].items;
    r.dispose();
    return items;
  };
  const keys = (l) => l.map((it) => it.key);
  const bare = (l) => l.map(({ weave, ...it }) => it).sort((a, b) => (a.key < b.key ? -1 : 1));
  const nine = run({ garden: 9 });
  const eight = run({ garden: 8 });
  assert.notDeepEqual(keys(nine), keys(eight), 'the paint order crosses');
  assert.deepEqual(bare(nine), bare(eight), 'and no mark moves, grows or changes colour');
  assert.deepEqual(keys(run({ garden: 9 })), keys(nine), 'same in, same out');
  const still = (items, why) => assert.ok(!items.some((it) => it.weave), why);
  still(eight, 'law 8');
  still(run({ garden: 9, drawLaw: 0 }), 'draw law 0');
  still(run({ garden: 9 }, { overlapMode: 'overprint' }), 'overprint');
  still(run({ garden: 9 }, {}, { gardenShed: gardenShedInput(2) }), 'shed');
  assert.deepEqual(keys(run({ garden: 9 }, {}, {}, 15.5)), keys(run({ garden: 8 }, {}, {}, 15.5)), 'home again');
  // W3 on the real stage: every copy right after its original, all the way through the pass
  for (const into of [2.5, 4, 8, 11]) {
    const l = keys(run({ garden: 9 }, { mirror: 'x' }, {}, into));
    const pairs = l.filter((k) => k && k.endsWith('-mx'));
    assert.ok(pairs.length > 0, 'the stage is mirrored');
    for (const k of pairs) assert.equal(l[l.indexOf(k) - 1], k.slice(0, -3), `mirrored at ${into}`);
  }
  // bands on the real stage
  const ranks = nine.map((it) => BANDS.indexOf(bandOf(it)));
  assert.ok(ranks.every((r) => r >= 0));
});

console.log(`weave.selfcheck: ${n} checks passed`);
