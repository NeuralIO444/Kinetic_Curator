// gardenTrails.selfcheck.mjs — GARDEN GD6 (#2842): trails and motion bloom (pure; the resolver hook waits its turn).
//
//   A speeds   still marks read 0; moving marks are told apart by the threshold; a sine's turnaround does not blink.
//   B bloom    only moving marks carry `gardenBloom` (0..1]; still marks keep their object; every Canon style blooms.
//   C parity   no law, an older law, both rungs shed, or a still stage = the very same GD2 array / entries.
//   D trails   moving marks get a kc-trail/1 line tagged band 'floor', drawn by the existing line pass; still marks none.
//   E fade     the line outlives its mark's motion and dissolves slowly: monotonic, still there a bar on, gone after two.
//   F shed     bloom and trails switch off separately, and the report names what is off.
//   G replay   same inputs, same output; a snapshot restores the lines; a rewind empties them.
//   H dial     where the TRAILS dial already holds a mark's line, the garden adds none.
import assert from 'node:assert/strict';
import { createLiveResolver } from '../gl/liveResolve.mjs';
import { DEFAULT_LAYOUT_PARAMS } from '../data/layout-modes.js';
import { readFileSync } from 'node:fs';
import {
  GARDEN_MOVING,
  GARDEN_TRAIL_PARAMS,
  gardenSpeeds,
  bloomWeight,
  tagGardenMotion,
  gardenShedReport,
  createGardenTrailStage,
} from './gardenTrails.mjs';
import { applyGarden } from './gardenOscillate.mjs';
import { TRAIL_RECORD } from './trail.mjs';
import { trailInstances } from '../gl/trailLines.mjs';
import { CANON_STYLE_IDS } from '../data/canon/styles.js';
import { lawFor, LIVE_MOTION_LAW } from './motionLaw.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const LAW = 3; // whatever number the wiring names
const ITEMS = [
  { key: 'a', assetId: 'x', x: 150, y: 120, scale: 1, rotation: 0, alpha: 100, color: '#cc3322', castLead: true },
  { key: 'b', assetId: 'x', x: 820, y: 640, scale: 1, rotation: 0, alpha: 100, color: '#2233cc' },
  { key: 'still', assetId: 'none', x: 500, y: 350, scale: 1, rotation: 0, alpha: 100, color: '#222222' },
];
const opts = (t, style = 'organic', extra = {}) => ({
  t,
  seed: 5,
  W: 1000,
  H: 700,
  styleOf: (it) => (it.assetId === 'x' ? style : null),
  secPerBeat: 0.5,
  law: lawFor(LIVE_MOTION_LAW),
  gardenLaw: LAW,
  trailsLaw: LAW,
  ...extra,
});
const frame = (t, style, extra) => {
  const o = opts(t, style, extra);
  const moved = applyGarden(ITEMS, o);
  return { o, moved, tagged: tagGardenMotion(ITEMS, moved, o) };
};
const run = (stage, from, to, style = 'japanese', extra = {}) => {
  let entry = null;
  for (let t = from; t <= to + 1e-9; t += 1 / 32) {
    stage.begin({ t, gardenLaw: LAW, trails: extra.trails });
    entry = { id: 'L', items: frame(t, style, extra).tagged };
    stage.apply([entry]);
  }
  return entry;
};

ok('A speeds: still reads 0; the threshold tells them apart; a turnaround holds', () => {
  const { o, moved } = frame(9);
  const s = gardenSpeeds(ITEMS, moved, o);
  assert.deepEqual(s[2], { px: 0, deg: 0, scale: 0 });
  assert.equal(bloomWeight(s[2]), 0);
  assert.equal(bloomWeight({ px: GARDEN_MOVING.pxPerSec, deg: 0, scale: 0 }), 0);
  assert.equal(bloomWeight({ px: GARDEN_MOVING.pxPerSec * 2, deg: 0, scale: 0 }), 1);
  // japanese's long sine turns round twice a period; with the one-beat window its lead never reads as still
  let dips = 0;
  for (let t = 5; t < 69; t += 1 / 16) if (!frame(t, 'japanese').tagged[0].gardenBloom) dips++;
  assert.equal(dips, 0, `${dips} frames of blink`);
});

ok('B bloom: only moving marks, weights in (0, 1], in every Canon style', () => {
  for (const style of CANON_STYLE_IDS) {
    let bloomed = 0;
    for (let t = 4.3; t < 40; t += 0.7) {
      const { tagged, moved } = frame(t, style);
      assert.equal(tagged[2], ITEMS[2], 'the still mark is the placed object');
      tagged.forEach((it, i) => {
        if (it.gardenBloom === undefined) return;
        assert.ok(it.gardenBloom > 0 && it.gardenBloom <= 1);
        assert.notEqual(moved[i], ITEMS[i]);
        bloomed++;
      });
    }
    assert.ok(bloomed > 0, `${style} never blooms: thresholds too high`);
  }
});

ok('C parity: absent inputs are GD2', () => {
  for (const extra of [{ trailsLaw: undefined }, { trailsLaw: LAW + 1 }, { bloom: false, trails: false }, { t: 0 }]) {
    const { moved, tagged } = frame(9, 'organic', extra);
    assert.equal(tagged, moved, JSON.stringify(extra));
  }
  for (const stage of [createGardenTrailStage(), createGardenTrailStage({ law: LAW + 1 })]) {
    const entry = run(stage, 4, 8);
    assert.equal('trails' in entry, false);
    assert.equal(stage.snapshotState(), null);
  }
});

ok('D trails: kc-trail/1 floor-band lines for moving marks only, drawable by the line pass', () => {
  const stage = createGardenTrailStage({ law: LAW });
  const entry = run(stage, 4, 10);
  assert.equal(stage.snapshotState().rec.record, TRAIL_RECORD);
  assert.deepEqual(entry.trails.map((l) => l.key).sort(), ['a', 'b']);
  for (const l of entry.trails) {
    assert.equal(l.band, 'floor');
    assert.ok(l.pts.length >= 2);
    for (const p of l.pts) assert.ok(p.alpha >= 0 && p.alpha <= 1 && p.width > 0 && Number.isFinite(p.x + p.y));
  }
  assert.ok(trailInstances([entry]).L.count > 0);
});

ok('E fade: slow and monotonic, there a bar after the mark stops, gone after two', () => {
  const stage = createGardenTrailStage({ law: LAW });
  run(stage, 4, 10);
  const at = (t) => {
    stage.begin({ t, gardenLaw: LAW });
    const e = { id: 'L', items: ITEMS };
    stage.apply([e]);
    return e.trails || [];
  };
  let last = Infinity;
  for (let t = 10.5; t < 10 + GARDEN_TRAIL_PARAMS.lingerBeats; t += 0.5) {
    const lines = at(t);
    // the oldest sample still standing belongs to a fixed history, so total ink can only fall
    const ink = lines.flatMap((l) => l.pts.slice(1)).reduce((s, p) => s + p.alpha, 0);
    assert.ok(ink <= last + 1e-6, `ink rose at ${t}`);
    last = ink;
    if (t === 14) assert.ok(lines.length > 0, 'still there a bar on');
  }
  assert.equal(at(10 + GARDEN_TRAIL_PARAMS.lingerBeats + 1).length, 0);
});

ok('F shed: two separate rungs, reported', () => {
  const noBloom = frame(9, 'japanese', { bloom: false }).tagged;
  assert.ok(noBloom.every((it) => !it.gardenBloom) && noBloom.some((it) => it.gardenTrail));
  const noTrails = frame(9, 'japanese', { trails: false }).tagged;
  assert.ok(noTrails.every((it) => !it.gardenTrail) && noTrails.some((it) => it.gardenBloom));
  const stage = createGardenTrailStage({ law: LAW });
  run(stage, 4, 10);
  assert.equal('trails' in run(stage, 10.1, 10.2, 'japanese', { trails: false }), false);
  assert.equal(stage.size, 0);
  assert.deepEqual(gardenShedReport(), []);
  assert.deepEqual(gardenShedReport({ bloom: false }), ['garden-bloom']);
  assert.deepEqual(gardenShedReport({ bloom: false, trails: false }), ['garden-bloom', 'garden-trails']);
});

ok('G replay: deterministic, snapshot restores, a rewind empties', () => {
  const a = createGardenTrailStage({ law: LAW });
  const b = createGardenTrailStage({ law: LAW });
  assert.deepEqual(run(a, 4, 9), run(b, 4, 9));
  const c = createGardenTrailStage({ law: LAW });
  c.restoreState(JSON.parse(JSON.stringify(a.snapshotState())));
  assert.deepEqual(run(c, 9.03125, 11), run(a, 9.03125, 11));
  a.begin({ t: 1, gardenLaw: LAW });
  assert.equal(a.size, 0);
});

ok('H dial: a line the TRAILS dial already holds is not doubled', () => {
  const stage = createGardenTrailStage({ law: LAW });
  run(stage, 4, 10);
  stage.begin({ t: 10.03125, gardenLaw: LAW });
  const dial = { key: 'a', color: '#000000', pts: [] };
  const e = { id: 'L', items: frame(10.03125, 'japanese').tagged, trails: [dial] };
  stage.apply([e]);
  assert.equal(e.trails.filter((l) => l.key === 'a').length, 1);
  assert.equal(e.trails[0], dial);
});

const liveInput = (mb) => ({
  layers: [{ id: 'lyr-a', name: 'A', visible: true, layerBlendMode: 'normal', layerOpacity: 1 }],
  activeLayerId: 'lyr-a',
  layerSnapshots: {},
  seed: 1234,
  paletteId: 'bone',
  paletteOverrides: null,
  userPalettes: [],
  layoutParams: { ...DEFAULT_LAYOUT_PARAMS, mode: 'scatter', count: 24, lifeDrift: 0, kinemeBreath: 0, kinemeDrift: 0 },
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
  lifecycle: true,
  frameClock: { law: 1, beatPos: mb, motionBeats: mb, bpm: 120, rateStep: 1 },
});
// Wired (2026-12-21, garden law 6): the resolver tags and trails moving marks only at law 6+; law 5 has neither.
ok('wired: law 6 trails and tags bloom, law 5 does not', () => {
  const run = (garden) => {
    const r = createLiveResolver({ garden });
    let lines = 0;
    let bloom = 0;
    let xy = [];
    for (let f = 0; f < 120; f++) {
      const res = r.resolveLayers(liveInput(6 + f / 30));
      const e = (Array.isArray(res) ? res : res.layers)[0];
      lines += (e.trails || []).length;
      bloom += e.items.filter((it) => it.gardenBloom > 0).length;
      xy.push(JSON.stringify(e.items.map((it) => [it.x, it.y])));
    }
    return { lines, bloom, xy };
  };
  const a = run(6);
  const b = run(5);
  assert.deepEqual(a.xy, b.xy, 'trails and tags move nothing');
  assert.equal(b.lines, 0);
  assert.equal(b.bloom, 0);
  assert.ok(a.bloom > 0, 'moving marks are tagged at law 6');
  assert.ok(a.lines > 0, 'and leave lines');
  const lr = readFileSync(new URL('../gl/liveResolve.mjs', import.meta.url), 'utf8');
  assert.ok(lr.indexOf('gardenTrails.apply(out);') > lr.indexOf('trailStage.end();'), "after the TRAILS dial's lines");
});

console.log(`gardenTrails.selfcheck: ok (${n} checks)`);
