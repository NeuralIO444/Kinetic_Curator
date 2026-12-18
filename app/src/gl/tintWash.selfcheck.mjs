// tintWash.selfcheck.mjs — #624: the WASH soak's contract.
// The wavefront is center-out and seeded; every adoption completes by t=1;
// rapid re-taps re-base from displayed colors; MIX 0 is an instant cut.
import assert from 'node:assert/strict';
import {
  createTintWash,
  applyWash,
  colorMap,
  washKey,
  paletteIdentity,
  hash01,
  hexToRgb,
  rgbToHex,
  lerpHex,
  smootherstep,
  waveRank,
  adoptionDelay,
  WASH_SALT,
  WASH_WAVE_SPAN,
  WASH_JITTER_SPAN,
  WASH_ADOPT_SPAN,
  FADE_JITTER_SPAN,
  FADE_ADOPT_SPAN,
  scheduleFor,
  washRanksByHop,
  hopRankMap,
} from './tintWash.mjs';
import { lawFor, LIVE_MOTION_LAW } from '../engine/motionLaw.mjs';
import { waveRanks } from '../engine/wave.mjs';
import { mkRng } from '../engine/prng.js';

let n = 0;
function ok(name, fn) {
  n++;
  try {
    fn();
    console.log(`ok ${n} - ${name}`);
  } catch (e) {
    console.error(`not ok ${n} - ${name}\n  ${e.message}`);
    process.exitCode = 1;
  }
}

/** A fake resolveLayers() result: one layer, items with x/y/color/accent. */
function fakeResolved(items, layerId = 'L1') {
  return [{ id: layerId, isFx: false, items }];
}
const mkItem = (x, y, color = '#111111', accent = '#222222') => ({ x, y, color, accent });

const baseInput = (over = {}) => ({
  identity: paletteIdentity('p1', null, null),
  mode: 'WASH',
  mixSeconds: 2,
  now: 0,
  seed: 7,
  bg: '#000000',
  lastResolved: null,
  ...over,
});
const id2 = () => paletteIdentity('p2', null, null);

ok('color utils: hex round-trips and lerps', () => {
  assert.deepEqual(hexToRgb('#ff0000'), [255, 0, 0]);
  assert.deepEqual(hexToRgb('#0f0'), [0, 255, 0]);
  assert.deepEqual(hexToRgb('abc'), [170, 187, 204]);
  assert.equal(hexToRgb('nope'), null);
  assert.equal(hexToRgb(null), null);
  assert.equal(rgbToHex([255, 0, 0]), '#ff0000');
  assert.equal(lerpHex('#000000', '#ffffff', 0), '#000000');
  assert.equal(lerpHex('#000000', '#ffffff', 1), '#ffffff');
  // garbage never blanks an item: degrades to the good side
  assert.equal(lerpHex('junk', '#ffffff', 0.5), '#ffffff');
  assert.equal(lerpHex('#000000', 'junk', 0.5), '#000000');
  assert.ok(Math.abs(smootherstep(0.5) - 0.5) < 1e-9, 'smootherstep is symmetric');
  assert.equal(smootherstep(0), 0);
  assert.equal(smootherstep(1), 1);
});

ok('waveRank: center first, corners last, garbage mid-field', () => {
  assert.equal(waveRank(500, 350), 0);
  assert.ok(waveRank(0, 0) > 0.99, 'corner ranks ~1');
  assert.ok(waveRank(1000, 350) < waveRank(0, 0), 'edge midpoint ranks below the corner');
  assert.equal(waveRank(NaN, 10), 0.5);
  assert.equal(waveRank(undefined, undefined), 0.5);
});

ok('schedule: seeded, bounded, wave spans the wash', () => {
  const a = adoptionDelay(3, 7, 0.4);
  const b = adoptionDelay(3, 7, 0.4);
  assert.equal(a, b, 'same (index, seed) replays the same delay');
  const c = adoptionDelay(3, 8, 0.4);
  assert.notEqual(a, c, 'a different seed jitters differently');
  // bounds: rank in [0,1], jitter in [0,1)
  for (let i = 0; i < 50; i++) {
    const d = adoptionDelay(i, 7, Math.random());
    assert.ok(d >= 0 && d < WASH_WAVE_SPAN + WASH_JITTER_SPAN, `delay ${d} in range`);
    assert.ok(d + WASH_ADOPT_SPAN <= 1 + 1e-9, 'every adoption completes by t=1');
  }
  assert.ok(Math.abs(WASH_WAVE_SPAN + WASH_JITTER_SPAN + WASH_ADOPT_SPAN - 1) < 1e-9, 'spans sum to exactly 1');
  // wavefront order: center item starts before corner item, same seed
  const dCenter = adoptionDelay(0, 7, 0);
  const dCorner = adoptionDelay(0, 7, 1);
  assert.ok(dCenter < dCorner, 'center adopts before the corner');
});

ok('hash01 is index-stable and spread', () => {
  assert.equal(hash01(5, 11), hash01(5, 11));
  const vals = Array.from({ length: 20 }, (_, i) => hash01(i, 11));
  assert.ok(new Set(vals).size > 15, 'jitter actually varies per node');
  assert.ok(
    vals.every((v) => v >= 0 && v < 1),
    'hash in [0,1)',
  );
});

ok('idle when nothing changed; starts on palette identity change', () => {
  const w = createTintWash();
  const r1 = w.update(baseInput({ lastResolved: fakeResolved([mkItem(500, 350)]) }));
  assert.equal(r1.washing, false, 'first sighting only baselines, no wash');
  const r2 = w.update(baseInput({ now: 100, lastResolved: fakeResolved([mkItem(500, 350)]) }));
  assert.equal(r2.washing, false, 'same identity stays idle');
  const r3 = w.update(baseInput({ identity: id2(), now: 200, lastResolved: fakeResolved([mkItem(500, 350)]) }));
  assert.equal(r3.washing, true, 'palette id change starts the soak');
  assert.equal(r3.t, 0, 'clock starts at t=0');
});

ok('non-WASH/FADE modes never soak', () => {
  for (const mode of ['INJECT', undefined]) {
    const w = createTintWash();
    w.update(baseInput({ mode, lastResolved: fakeResolved([mkItem(0, 0)]) }));
    const r = w.update(baseInput({ mode, identity: id2(), now: 100, lastResolved: fakeResolved([mkItem(0, 0)]) }));
    assert.equal(r.washing, false, `mode ${mode} does not start a wash`);
  }
});

ok('MIX 0 is an instant cut, like everywhere else', () => {
  const w = createTintWash();
  w.update(baseInput({ lastResolved: fakeResolved([mkItem(0, 0)]) }));
  const r = w.update(
    baseInput({
      identity: id2(),
      mixSeconds: 0,
      now: 50,
      bg: '#ffffff',
      lastResolved: fakeResolved([mkItem(0, 0, '#ffffff')]),
    }),
  );
  assert.equal(r.washing, false);
  assert.equal(r.bg, '#ffffff', 'bg cuts straight to the new palette');
});

ok('applyWash: center adopts before the corner, old colors hold until their delay', () => {
  const w = createTintWash();
  const oldItems = fakeResolved([mkItem(500, 350, '#111111', '#222222'), mkItem(0, 0, '#111111', '#222222')]);
  w.update(baseInput({ lastResolved: oldItems }));
  // palette flips: new items carry the new colors
  const newItems = fakeResolved([mkItem(500, 350, '#eeeeee', '#dddddd'), mkItem(0, 0, '#eeeeee', '#dddddd')]);
  const ev = w.update(baseInput({ identity: id2(), now: 0, bg: '#ffffff', lastResolved: oldItems }));
  assert.equal(ev.washing, true);

  // t=0: nothing adopted yet — both show old colors
  applyWash(newItems, { ...ev, t: 0 });
  assert.equal(newItems[0].items[0].color, '#111111', 'center still old at t=0');
  assert.equal(newItems[0].items[1].color, '#111111', 'corner still old at t=0');

  // mid-wash: the center (rank 0, small jitter) has started; the corner (rank ~1) has not
  const tMid = 0.35;
  const dCenter = adoptionDelay(0, 7, waveRank(500, 350));
  const dCorner = adoptionDelay(1, 7, waveRank(0, 0));
  assert.ok(dCenter < tMid && dCorner > tMid, 'test premise: mid-wash splits the two');
  const midItems = fakeResolved([mkItem(500, 350, '#eeeeee', '#dddddd'), mkItem(0, 0, '#eeeeee', '#dddddd')]);
  applyWash(midItems, { ...ev, t: tMid });
  assert.notEqual(midItems[0].items[0].color, '#111111', 'center is adopting mid-wash');
  assert.equal(midItems[0].items[1].color, '#111111', 'corner still holds old mid-wash');

  // t=1: everything fully new
  const endItems = fakeResolved([mkItem(500, 350, '#eeeeee', '#dddddd'), mkItem(0, 0, '#eeeeee', '#dddddd')]);
  applyWash(endItems, { ...ev, t: 1 });
  assert.equal(endItems[0].items[0].color, '#eeeeee');
  assert.equal(endItems[0].items[1].color, '#eeeeee');
});

ok('bg lerps over the whole wash', () => {
  const w = createTintWash();
  w.update(baseInput({ bg: '#000000', lastResolved: fakeResolved([]) }));
  const ev = w.update(baseInput({ identity: id2(), now: 1000, bg: '#ffffff', lastResolved: fakeResolved([]) }));
  assert.equal(ev.bg, '#000000', 'bg starts old');
  const mid = w.update(baseInput({ identity: id2(), now: 2000, bg: '#ffffff', lastResolved: fakeResolved([]) }));
  assert.equal(mid.bg, '#808080', 'bg is halfway at t=0.5');
  const done = w.update(baseInput({ identity: id2(), now: 3000, bg: '#ffffff', lastResolved: fakeResolved([]) }));
  assert.equal(done.washing, false);
  assert.equal(done.bg, '#ffffff', 'bg lands new at t=1');
});

ok('rapid re-tap re-bases from displayed colors (DJ re-base)', () => {
  const w = createTintWash();
  const oldItems = fakeResolved([mkItem(500, 350, '#111111', '#222222')]);
  w.update(baseInput({ lastResolved: oldItems }));
  const ev1 = w.update(baseInput({ identity: id2(), now: 0, bg: '#111111', lastResolved: oldItems }));
  // run to mid-adoption with the first wash displayed: pick t strictly inside
  // this item's own adoption window so the displayed color is genuinely between
  const d0 = adoptionDelay(0, 7, waveRank(500, 350));
  const tMidAdopt = d0 + WASH_ADOPT_SPAN / 2;
  const shown1 = fakeResolved([mkItem(500, 350, '#eeeeee', '#dddddd')]);
  applyWash(shown1, { ...ev1, t: tMidAdopt });
  const displayedMid = shown1[0].items[0].color;
  assert.notEqual(displayedMid, '#111111', 'premise: mid-wash color is between');
  assert.notEqual(displayedMid, '#eeeeee', 'premise: mid-wash color is between');
  // second tap: re-base — the new "from" is the displayed mid-wash color
  const shown2 = fakeResolved([mkItem(500, 350, '#0000ff', '#0000cc')]);
  const ev2 = w.update(baseInput({ id: 'p3', now: 1000, bg: '#0000ff', lastResolved: shown1 }));
  assert.equal(ev2.washing, true, 're-tap restarts the soak');
  assert.equal(ev2.t, 0, 'clock restarts');
  applyWash(shown2, { ...ev2, t: 0 });
  assert.equal(shown2[0].items[0].color, displayedMid, 're-based from displayed, not from the first palette');
});

ok('colorMap keys are layer-scoped; FX layers skipped', () => {
  const m = colorMap([
    { id: 'A', isFx: false, items: [mkItem(0, 0, '#111111', '#222222')] },
    { id: 'B', isFx: false, items: [mkItem(0, 0, '#333333', '#444444')] },
    { id: 'FX', isFx: true, items: [mkItem(0, 0, '#555555', '#666666')] },
  ]);
  assert.equal(m.get(washKey('A', 0)).color, '#111111');
  assert.equal(m.get(washKey('B', 0)).color, '#333333');
  assert.equal(m.has(washKey('FX', 0)), false, 'FX layers carry no items');
  assert.equal(colorMap(null).size, 0, 'null-safe');
  assert.equal(colorMap('junk').size, 0, 'garbage-safe');
});

ok('wash completes and hands off cleanly at t=1', () => {
  const w = createTintWash();
  w.update(baseInput({ lastResolved: fakeResolved([mkItem(0, 0)]) }));
  w.update(baseInput({ identity: id2(), now: 0, bg: '#ffffff', lastResolved: fakeResolved([mkItem(0, 0)]) }));
  const done = w.update(
    baseInput({ identity: id2(), now: 2000, bg: '#ffffff', lastResolved: fakeResolved([mkItem(0, 0, '#ffffff')]) }),
  );
  assert.equal(done.washing, false, 't>=1 ends the wash');
  const idle = w.update(
    baseInput({ identity: id2(), now: 2100, bg: '#ffffff', lastResolved: fakeResolved([mkItem(0, 0, '#ffffff')]) }),
  );
  assert.equal(idle.washing, false, 'stays idle after handoff');
});

ok('paletteIdentity is content-stable across structured clones', () => {
  // The worker receives state via postMessage, which structured-clones every
  // array — a fresh userPalettes reference each UPDATE_STATE. Reference
  // equality would restart the wash every frame; the identity must be
  // content-based.
  const a = paletteIdentity('p1', null, []);
  const b = paletteIdentity('p1', null, []);
  assert.equal(a, b, 'empty arrays compare equal');
  assert.notEqual(a, paletteIdentity('p2', null, []), 'different id differs');
  assert.notEqual(a, paletteIdentity('p1', { bg: '#fff' }, []), 'overrides differ');
  const w = createTintWash();
  // Simulate the worker: same content, fresh array references each frame.
  w.update(baseInput({ identity: paletteIdentity('p1', null, []), lastResolved: fakeResolved([mkItem(0, 0)]) }));
  const r = w.update(
    baseInput({ identity: paletteIdentity('p1', null, []), now: 100, lastResolved: fakeResolved([mkItem(0, 0)]) }),
  );
  assert.equal(r.washing, false, 'fresh-but-equal arrays do not restart the wash');
});

// ── #632 FADE — the default mode: colour-only, per-node, seeded ───────────
const fadeItems = () =>
  Array.from({ length: 24 }, (_, i) => mkItem((i * 41) % 1000, (i * 67) % 700, '#111111', '#222222'));
/** Drive a FADE from p1→p2 and apply it at fraction t; returns the displayed items. */
function fadeAt(t, seed = 7, mix = 2) {
  const w = createTintWash();
  const old = fakeResolved(fadeItems());
  w.update(baseInput({ mode: 'FADE', seed, lastResolved: old }));
  // the change frame starts the clock at now=0; the frame under test lands at t
  w.update(
    baseInput({ mode: 'FADE', seed, identity: id2(), now: 0, mixSeconds: mix, bg: '#000000', lastResolved: old }),
  );
  const ev = w.update(
    baseInput({
      mode: 'FADE',
      seed,
      identity: id2(),
      now: t * mix * 1000,
      mixSeconds: mix,
      bg: '#000000',
      lastResolved: old,
    }),
  );
  const next = fakeResolved(fadeItems().map((it) => ({ ...it, color: '#ffffff', accent: '#ffffff' })));
  if (ev.washing) applyWash(next, ev);
  return { ev, items: next[0].items };
}

ok('FADE: a palette press starts a soak, sized to the MIX time', () => {
  const { ev } = fadeAt(0.25);
  assert.equal(ev.washing, true);
  assert.equal(ev.mode, 'FADE');
  assert.ok(Math.abs(ev.t - 0.25) < 1e-9, 't follows paletteMixSeconds');
  assert.equal(fadeAt(2 / 4, 7, 4).ev.t, 0.5, 'a longer slider stretches the same fade');
});

ok('FADE: no wavefront — delay ignores position; spans sum to 1', () => {
  assert.equal(adoptionDelay(5, 7, 0, 'FADE'), adoptionDelay(5, 7, 1, 'FADE'), 'rank does not move a FADE delay');
  assert.ok(Math.abs(FADE_JITTER_SPAN + FADE_ADOPT_SPAN - 1) < 1e-9);
  for (let i = 0; i < 200; i++) {
    assert.ok(adoptionDelay(i, 9, 0.5, 'FADE') + FADE_ADOPT_SPAN <= 1 + 1e-9, 'every node finishes by t=1');
  }
});

ok('FADE: same seed → same adoption order; different seed differs', () => {
  const a = fadeAt(0.5, 7).items.map((it) => it.color);
  assert.deepEqual(
    a,
    fadeAt(0.5, 7).items.map((it) => it.color),
    'same seed replays the same fade',
  );
  assert.notDeepEqual(
    a,
    fadeAt(0.5, 99).items.map((it) => it.color),
    'another seed fades in another order',
  );
  assert.ok(new Set(a).size > 1, 'nodes are at different stages mid-fade');
});

ok('FADE: colours only — never touches size/position; ends exactly on the new palette', () => {
  const mid = fadeAt(0.5).items;
  fadeItems().forEach((it, i) => {
    assert.equal(mid[i].x, it.x);
    assert.equal(mid[i].y, it.y);
    assert.equal('scale' in mid[i], false, 'no size field written');
  });
  const start = fadeAt(0).items;
  assert.ok(
    start.every((it) => it.color === '#111111'),
    't=0 shows the old colours',
  );
  const end = fadeAt(0.999).items;
  assert.ok(
    end.every((it) => it.color !== '#111111'),
    'almost done: every node has started',
  );
  assert.equal(fadeAt(1).ev.washing, false, 'at t=1 the fade hands off to the plain new palette');
});

// ── teamLab TL5.2 (#2747): WAVE is WASH — hop rank under law v1, spans from the law, law v0 = today ───────────
const scatterItems = (count, seed) => {
  const r = mkRng(seed);
  return Array.from({ length: count }, (_, i) => mkItem(r() * 1000, r() * 700, '#101010', '#202020'));
};
/** Start a wash on `items` under `law` (undefined = the live default); the new palette's colours are '#f0f0f0'. */
function startWash(items, law, mode = 'WASH') {
  const w = createTintWash();
  const extra = law === undefined ? {} : { law };
  w.update(baseInput({ mode, ...extra, lastResolved: fakeResolved(items) }));
  const ev = (now) => w.update(baseInput({ mode, ...extra, identity: id2(), now, lastResolved: fakeResolved(items) }));
  return { w, ev };
}
const newPalette = (items) => items.map((it) => ({ ...it, color: '#f0f0f0', accent: '#e0e0e0' }));

ok(
  'the WASH spans are motion-law constants: v0 is the constants above, v1 keeps them, both sum to 1; FADE is no law row',
  () => {
    for (const v of [0, 1]) {
      const w = lawFor(v).wash;
      assert.equal(w.wave, WASH_WAVE_SPAN);
      assert.equal(w.jitter, WASH_JITTER_SPAN);
      assert.equal(w.adopt, WASH_ADOPT_SPAN);
      assert.ok(Math.abs(w.wave + w.jitter + w.adopt - 1) < 1e-12);
      assert.deepEqual({ ...scheduleFor('WASH', v) }, { wave: w.wave, jitter: w.jitter, adopt: w.adopt });
    }
    assert.equal(lawFor(0).wash.rank, 'euclid');
    assert.equal(lawFor(1).wash.rank, 'hop');
    assert.deepEqual({ ...scheduleFor('WASH', 99) }, { ...scheduleFor('WASH', 0) }, 'an unknown law reads as v0');
    for (const v of [0, 1])
      assert.deepEqual({ ...scheduleFor('FADE', v) }, { wave: 0, jitter: FADE_JITTER_SPAN, adopt: FADE_ADOPT_SPAN });
    assert.equal(washRanksByHop(0), false);
    assert.equal(washRanksByHop(1), true);
    assert.equal(washRanksByHop(7), false);
    assert.equal(LIVE_MOTION_LAW, 2, '#2868: the live law is v2');
    assert.deepEqual(lawFor(2).wash, lawFor(1).wash, '#2868: v2 washes exactly as v1, hop-ranked');
    assert.equal(washRanksByHop(2), true);
  },
);

ok('law v0 is today bit for bit: the event has no rank map, and every delay is the Euclidean one', () => {
  const items = scatterItems(30, 3);
  const { ev } = startWash(items, 0);
  const e = ev(500);
  assert.equal(e.washing, true);
  assert.equal(e.law, 0);
  assert.ok(!('rankByKey' in e), 'no rank map at v0');
  const frame = (t) => {
    const res = fakeResolved(newPalette(items));
    applyWash(res, { ...e, t });
    return res[0].items.map((it) => `${it.color}/${it.accent}`);
  };
  // the independent reference: today's formula, written out
  const ref = (t) =>
    newPalette(items).map((it, gi) => {
      const delay = waveRank(items[gi].x, items[gi].y) * 0.55 + hash01(gi, (e.seed ^ WASH_SALT) | 0) * 0.25;
      const p = (t - delay) / 0.2;
      return p <= 0
        ? '#101010/#202020'
        : p >= 1
          ? '#f0f0f0/#e0e0e0'
          : `${lerpHex('#101010', '#f0f0f0', p)}/${lerpHex('#202020', '#e0e0e0', p)}`;
    });
  for (const t of [0, 0.1, 0.3, 0.5, 0.7, 0.95, 1]) assert.deepEqual(frame(t), ref(t), `t=${t}`);
});

ok(
  'law v1 and the live default (v2, #2868) rank by hop: the event carries one rank per item, from engine/wave.mjs, starting at the centre',
  () => {
    const items = scatterItems(40, 5);
    const { ev } = startWash(items); // no law passed: the live default
    const e = ev(0);
    assert.equal(e.law, 2); // #2868: the live law; its wash rows are v1's (check 18)
    assert.ok(e.rankByKey instanceof Map && e.rankByKey.size === 40);
    const expected = waveRanks(items.map((it) => ({ x: it.x, y: it.y }))).rank;
    items.forEach((_, i) => assert.equal(e.rankByKey.get(washKey('L1', i)), expected[i]));
    const first = [...e.rankByKey.entries()].filter(([, r]) => r === 0);
    assert.equal(first.length, 1, 'exactly one item starts the wave');
    const near = items.reduce(
      (b, it, i) => (Math.hypot(it.x - 500, it.y - 350) < Math.hypot(items[b].x - 500, items[b].y - 350) ? i : b),
      0,
    );
    assert.equal(first[0][0], washKey('L1', near), 'the item nearest the stage centre');
    assert.equal(Math.max(...e.rankByKey.values()), 1);
  },
);

ok(
  'the ripple is visible mid-press and complete by the end: some items adopted, some still holding, all done at t=1',
  () => {
    const items = scatterItems(60, 11);
    const { ev } = startWash(items);
    const e = ev(0);
    const at = (t) => {
      const res = fakeResolved(newPalette(items));
      applyWash(res, { ...e, t });
      return res[0].items.map((it) => it.color);
    };
    const mid = at(0.5);
    const old = mid.filter((c) => c === '#101010').length;
    const done = mid.filter((c) => c === '#f0f0f0').length;
    assert.ok(old > 0 && done > 0, `mid-press: ${old} still old, ${done} already new, ${60 - old - done} mid-blend`);
    assert.ok(
      at(0).every((c) => c === '#101010'),
      'nothing has moved at t=0',
    );
    assert.ok(
      at(1).every((c) => c === '#f0f0f0'),
      'every item is on the new palette by t=1',
    );
    // over about one MIX: the last item starts adopting no later than wave + jitter of the wash
    const delays = items.map((_, gi) => adoptionDelay(gi, e.seed, e.rankByKey.get(washKey('L1', gi)), 'WASH', 1));
    assert.ok(Math.max(...delays) <= WASH_WAVE_SPAN + WASH_JITTER_SPAN + 1e-12);
    assert.ok(Math.min(...delays) >= 0);
  },
);

ok('the front follows the hops: a lower hop rank never starts later than a higher one by more than the jitter', () => {
  const items = scatterItems(50, 14);
  const { ev } = startWash(items);
  const e = ev(0);
  const d = (gi) => adoptionDelay(gi, e.seed, e.rankByKey.get(washKey('L1', gi)), 'WASH', 1);
  for (let i = 0; i < 50; i++)
    for (let j = 0; j < 50; j++) {
      const ri = e.rankByKey.get(washKey('L1', i));
      const rj = e.rankByKey.get(washKey('L1', j));
      if (rj - ri > WASH_JITTER_SPAN / WASH_WAVE_SPAN) assert.ok(d(i) < d(j), `${i} before ${j}`);
    }
});

ok(
  'the ranks are taken once at the start and held: items that move mid-wash never re-rank; same inputs, same wash',
  () => {
    const items = scatterItems(25, 2);
    const { w } = startWash(items);
    const first = w.update(baseInput({ identity: id2(), now: 0, lastResolved: fakeResolved(items) }));
    const moved = items.map((it) => ({ ...it, x: 1000 - it.x, y: 700 - it.y }));
    const later = w.update(baseInput({ identity: id2(), now: 800, lastResolved: fakeResolved(moved) }));
    assert.strictEqual(later.rankByKey, first.rankByKey, 'the same rank map for the whole wash');
    const a = startWash(items).ev(0);
    const b = startWash(items).ev(0);
    assert.deepEqual([...a.rankByKey], [...b.rankByKey]);
  },
);

ok('FADE is byte-identical under every law: no rank map, no law key, the same event', () => {
  const items = scatterItems(20, 8);
  const strip = (e) => JSON.stringify(e, (k, v) => (v instanceof Map ? [...v] : v));
  const base = startWash(items, undefined, 'FADE').ev(300);
  for (const law of [0, 1]) {
    const e = startWash(items, law, 'FADE').ev(300);
    assert.equal(strip(e), strip(base));
    assert.ok(!('law' in e) && !('rankByKey' in e));
  }
});

ok('hopRankMap: FX layers carry no items; empty and junk give an empty map; keys are layer-scoped', () => {
  assert.equal(hopRankMap(null).size, 0);
  assert.equal(hopRankMap([]).size, 0);
  const resolved = [
    { id: 'A', isFx: false, items: [mkItem(500, 350), mkItem(900, 600)] },
    { id: 'fx', isFx: true, items: [mkItem(1, 1)] },
    { id: 'B', isFx: false, items: [mkItem(100, 100)] },
  ];
  const m = hopRankMap(resolved);
  assert.deepEqual([...m.keys()], ['A:0', 'A:1', 'B:0']);
  assert.equal(m.get('A:0'), 0, 'the centre item starts the wave across layers');
  assert.equal(Math.max(...m.values()), 1);
  const one = hopRankMap([{ id: 'A', isFx: false, items: [mkItem(10, 10)] }]);
  assert.equal(one.get('A:0'), waveRank(10, 10), 'a lone item falls back to the Euclidean rank');
});

ok('an item the map lacks (joined mid-wash, junk position) still ranks Euclidean: nothing blanks', () => {
  const items = scatterItems(10, 6);
  const { ev } = startWash(items);
  const e = ev(0);
  const res = fakeResolved([...newPalette(items), mkItem(333, 222, '#f0f0f0', '#e0e0e0')]);
  assert.doesNotThrow(() => applyWash(res, { ...e, t: 0.6 }));
  assert.equal(res[0].items[10].color, '#f0f0f0', 'a joiner has no from-colour and already carries the new palette');
});

console.log(`\n${n} tests done`);
