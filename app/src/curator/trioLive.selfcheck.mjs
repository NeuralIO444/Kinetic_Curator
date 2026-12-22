// node src/curator/trioLive.selfcheck.mjs
// #1483 stage 1 PR 2 — Davis's conducting, live half, on the real bus: a proposal is gated, held to the phrase boundary,
// applied inside the clamps with his mark and its delta, announced and recorded; the artist's edits are sovereign; a
// take plays without it; and a take records and replays what he did.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { emit, on, Events } from '../composition/eventBus.js';
import { startTrio, setConductTap, setHandbackTap, DIAL_FOR_TARGET, getTrioView, subscribeTrio } from './trioLive.js';
import { forModel } from './mindContext.js';
import { createMindRecorder, checkMindRecord, createMindReplay } from './mindRecord.js';
import { sanitizeAudioRoutes, isDefaultRoutes } from '../data/audioRoutes.js';
import { DEFAULT_ROUTES, ROUTE_TARGETS } from '../gl/audioRoutes.mjs';
import { buildContext } from './mindContext.js';
import { ownableTargets, SPECTRUM_PARAMS, OWN_PHRASES, OWN_BARS, PHRASE_BARS, createConductor } from './mindConduct.js';
import { STAGE_CONTROLS } from './stageMoves.mjs';
import { routeDepthRange } from '../data/audioRoutes.js';
import { rulesReply } from './mindRules.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

const ADD = { op: 'add', input: 'band.mids', target: 'render.glow', depth: 0.3 };
/** A fresh trio on a fake store: state { audioRoutes, layoutParams }, a setter that mimics the bus -> store path. */
function rig({
  tier = 't3',
  replaying = false,
  activity = null,
  spectrum = undefined,
  marks = undefined,
  wet = undefined,
} = {}) {
  const st = { audioRoutes: null, layoutParams: { squash: 0, audioAlphaMod: 0.25 } };
  const subs = [];
  const set = (patch) => {
    const prev = { ...st };
    Object.assign(st, patch);
    subs.forEach((f) => f(st, prev));
  };
  const offSet = on(Events.AUDIO_ROUTES_SET, (p) => set({ audioRoutes: sanitizeAudioRoutes(p.routes) }));
  const out = { applied: [], dropped: [], taps: [] };
  const offRoute = on(Events.MIND_ROUTE, (e) => (e.status === 'applied' ? out.applied : out.dropped).push(e));
  setConductTap((e) => out.taps.push(e));
  const ctl = { replaying, tier };
  // stage 2: the marks live in the fake store's layoutParams; setMarkParam is the programmatic write (no bus event)
  const mk = marks ? { writes: [], locked: [] } : null;
  if (marks) Object.assign(st.layoutParams, marks);
  const trio = startTrio({
    getRoutes: () => st.audioRoutes,
    getTier: () => ctl.tier,
    getBands: () => [0.5, 0.4, 0.3, 0.3, 0.2, 0.2, 0.1],
    getActivity: activity ? () => activity : null,
    ...(spectrum !== undefined ? { getSpectrum: spectrum } : {}),
    ...(wet !== undefined ? { getWet: () => wet } : {}),
    isReplaying: () => ctl.replaying,
    ...(mk
      ? {
          getMarks: () => ({
            map: st.layoutParams.spectrumMap,
            scale: st.layoutParams.spectrumScale,
            displace: st.layoutParams.spectrumDisplace,
            colour: st.layoutParams.spectrumColour,
            locked: mk.locked,
          }),
          setMarkParam: (key, value) => {
            mk.writes.push([key, value]);
            st.layoutParams = { ...st.layoutParams, [key]: value };
          },
        }
      : {}),
    subscribe: (f) => {
      subs.push(f);
      return () => {};
    },
  });
  const bar = (b) => emit(Events.CLOCK_BAR, { bar: b });
  const request = (b, route = ADD) =>
    emit(Events.MIND_REQUEST, {
      persona: 'davis',
      bar: b,
      backend: 'rules',
      invented: false,
      reply: { propose: null, route },
    });
  const done = () => {
    trio.stop();
    offSet();
    offRoute();
    setConductTap(null);
  };
  return { st, set, out, trio, ctl, bar, request, done, mk };
}
const audioOn = () => emit(Events.AUDIO_INPUT, { source: 'mic' });

ok('a proposal is held to the phrase boundary, then applied with his mark and announced with its delta', () => {
  const g = rig();
  audioOn();
  g.bar(5);
  g.request(5);
  g.bar(6);
  g.bar(7);
  assert.equal(g.st.audioRoutes, null, 'nothing yet: it lands on the boundary');
  g.bar(8);
  assert.equal(g.out.applied.length, 1);
  const rows = g.st.audioRoutes;
  const mine = rows.find((r) => r.target === 'render.glow' && r.input === 'band.mids');
  assert.ok(mine && mine.by === 'davis' && mine.depth === 0.3, 'his row, tagged');
  assert.equal(rows.length, DEFAULT_ROUTES.length + 1, 'the default table, plus his');
  assert.equal(g.out.applied[0].landBar, 8);
  assert.deepEqual(g.out.applied[0].delta.before, null);
  assert.equal(g.out.taps.length, 1, 'handed to the take recorder');
  assert.equal(isDefaultRoutes(rows), false);
  g.done();
});

ok('one edit per phrase: one is held for the boundary, a second waits for the next phrase and is not dropped', () => {
  const g = rig();
  audioOn();
  const other = { op: 'add', input: 'band.air', target: 'color.hue', depth: 10 };
  g.bar(5);
  g.request(5);
  g.request(6, other);
  assert.deepEqual(g.out.dropped, [], 'held for the boundary: the same conducting said again is not a drop');
  g.bar(8);
  assert.equal(g.out.applied.length, 1);
  g.request(8, other); // bar 8 would land at 8, whose phrase has its edit: it waits for 12
  assert.deepEqual(g.out.dropped, [], 'nothing is dropped for the rate');
  g.bar(9);
  g.bar(11);
  assert.equal(g.out.applied.length, 1, 'not before its own phrase boundary');
  g.bar(12);
  assert.equal(g.out.applied.length, 2, 'the next phrase');
  assert.equal(g.out.applied[1].landBar, 12);
  g.done();
});

ok(
  'he does not go back to a target he just moved a row off, whoever speaks for him; the bars run out, and a load forgets',
  () => {
    const g = rig();
    audioOn();
    const move = (from, to) => ({ op: 'retarget', input: 'band.mids', from, to });
    const left = () => g.trio.showBlock().left;
    const to = () => g.st.audioRoutes.find((r) => r.by === 'davis').target;
    g.bar(5);
    g.request(5);
    g.bar(8);
    assert.deepEqual(left(), []);
    g.request(9, move('render.glow', 'render.breath'));
    g.bar(12);
    assert.equal(to(), 'render.breath');
    assert.deepEqual(left(), ['render.glow']);
    g.request(13, move('render.breath', 'render.glow'));
    assert.equal(g.out.dropped.at(-1).reason, 'just-left');
    g.bar(16);
    assert.equal(to(), 'render.breath', 'it stays where he put it');
    g.bar(43);
    assert.deepEqual(left(), ['render.glow'], '31 bars on');
    g.bar(44);
    assert.deepEqual(left(), [], '32 bars on he may');
    g.bar(1); // REC: the bars start again
    assert.deepEqual(left(), [], 'what had run out stays out');
    g.request(1, move('render.breath', 'render.squash'));
    g.bar(4);
    g.bar(0);
    assert.deepEqual(left(), ['render.breath'], 'and what had not is counted afresh');
    emit(Events.PROJECT_LOADED, {});
    assert.deepEqual(left(), []);
    g.done();
  },
);

ok('tier 2 does not ask for an add: no drop rows for what it may not make', () => {
  const g = rig({ tier: 't2' });
  audioOn();
  const mk = (tier) => buildContext({ layers: [], room: {}, audio: 'mic', tier, show: g.trio.showBlock() });
  for (let b = 1; b <= 6; b++) g.bar(b);
  assert.equal(rulesReply('davis', mk('t2'), { seed: 3 }).route, undefined, 'tier 2: no proposal the tier cannot make');
  assert.ok(rulesReply('davis', mk('t3'), { seed: 3 }).route, 'tier 3 does ask');
  g.done();
});

ok('tier gates it: tier 1 and no tier drop the proposal with its reason, and nothing changes', () => {
  for (const tier of ['t1', null]) {
    const g = rig({ tier });
    audioOn();
    g.bar(5);
    g.request(5);
    g.bar(8);
    assert.deepEqual(
      g.out.dropped.map((e) => e.reason),
      ['tier'],
    );
    assert.equal(g.st.audioRoutes, null);
    g.done();
  }
  const g = rig({ tier: 't2' });
  audioOn();
  g.bar(5);
  g.request(5);
  assert.equal(g.out.dropped[0].reason, 'tier', 'tier 2 may only nudge a depth, not add');
  g.done();
});

ok('the artist is sovereign: a route they edit owns its target; a dial they move owns its target', () => {
  const g = rig();
  audioOn();
  // the artist re-sets the glow route's depth in the MATRIX
  g.set({
    audioRoutes: sanitizeAudioRoutes([
      ...DEFAULT_ROUTES.map((r) => ({ ...r })),
      { input: 'band.sub', target: 'render.glow', depth: 0.2 },
    ]),
  });
  assert.deepEqual(g.trio.conductor.owned(), ['render.glow']);
  g.bar(5);
  g.request(5);
  assert.equal(g.out.dropped[0].reason, 'owned');
  // they move a dial: its target is theirs too
  // a recalled hit, a morph or an evolve rewrites many dials at once: that is not the artist moving a dial
  g.set({
    layoutParams: { ...g.st.layoutParams, squash: 0.9, breath: 0.2, kinemeRate: 3, hueRotate: 40, accumulation: true },
  });
  for (const t of ['render.squash', 'render.breath', 'clock.kinemeRate', 'color.hue', 'render.accum'])
    assert.equal(g.trio.conductor.isOwned(t), false, `a rewrite of the layout does not own ${t}`);
  // the slider's own event does
  emit(Events.LAYOUT_PARAM, { key: 'squash', value: 0.4 });
  assert.ok(g.trio.conductor.isOwned('render.squash'), 'squash dial -> render.squash');
  emit(Events.FEEL_APPLY, { id: 'violent' });
  assert.ok(
    g.trio.conductor.isOwned('render.scale') && g.trio.conductor.isOwned('render.alpha'),
    'a FEEL pill owns the audio feel targets',
  );
  emit(Events.LAYOUT_PARAM, { key: 'count', value: 40 });
  assert.equal(g.trio.conductor.isOwned('render.hue'), false, 'a dial that is no route target owns nothing');
  assert.deepEqual(DIAL_FOR_TARGET['render.squash'], ['squash']);
  for (const t of Object.keys(DIAL_FOR_TARGET))
    assert.ok(
      Object.prototype.hasOwnProperty.call(ROUTE_TARGETS, t) ||
        /^spectrum\.(map|scale|displace|colour)$/.test(t) ||
        STAGE_CONTROLS.some((c) => t === `param.${c.key}`),
      `${t} is a real route target (or a spectrum-marks dial, or a stage control)`,
    );
  g.done();
});

ok('editing his row makes it theirs: the mark clears, and undoing it counts toward his backoff', () => {
  const g = rig();
  audioOn();
  g.bar(5);
  g.request(5);
  g.bar(8);
  const before = g.st.audioRoutes;
  assert.equal(before.find((r) => r.target === 'render.glow' && r.input === 'band.mids').by, 'davis');
  // the artist nudges the depth of his row
  g.set({
    audioRoutes: before.map((r) => (r.input === 'band.mids' && r.target === 'render.glow' ? { ...r, depth: 0.45 } : r)),
  });
  const after = g.st.audioRoutes.find((r) => r.input === 'band.mids' && r.target === 'render.glow');
  assert.equal(after.by, undefined, 'the mark is cleared');
  assert.equal(after.depth, 0.45, 'their value is kept');
  assert.ok(g.trio.conductor.isOwned('render.glow'));
  g.done();
  // three reverts: he backs off
  const h = rig({ tier: 't4' });
  audioOn();
  const mine = [
    { op: 'add', input: 'band.air', target: 'color.hue', depth: 10 },
    { op: 'add', input: 'band.pres', target: 'render.alpha', depth: 5 },
    { op: 'add', input: 'band.mids', target: 'render.glow', depth: 0.3 },
  ];
  mine.forEach((op, i) => {
    const b = 8 * i + 1;
    h.bar(b);
    h.request(b, op);
    h.bar(b + 3); // lands on the boundary
    assert.ok(
      h.st.audioRoutes.some((r) => r.target === op.target && r.by === 'davis'),
      `edit ${i + 1} landed`,
    );
    h.set({ audioRoutes: h.st.audioRoutes.filter((r) => r.target !== op.target) }); // the artist removes it
  });
  h.bar(30);
  h.request(30, { op: 'add', input: 'band.mids', target: 'render.scale', depth: 0.15 });
  assert.equal(h.out.dropped.at(-1).reason, 'cooldown', 'three reverts: he goes quiet');
  h.done();
});

ok('audio off or a take playing: no proposal is applied, and the show block is absent', () => {
  const g = rig();
  g.bar(5);
  g.request(5);
  g.bar(8);
  assert.equal(g.out.applied.length + g.out.dropped.length, 0, 'audio never turned on');
  assert.equal(g.trio.showBlock(), null);
  audioOn();
  assert.ok(g.trio.showBlock() && g.trio.showBlock().routes.length === DEFAULT_ROUTES.length);
  emit(Events.AUDIO_INPUT, { source: 'none' });
  assert.equal(g.trio.showBlock(), null, 'audio off: conducting stops');
  g.done();
  const r = rig({ replaying: true });
  audioOn();
  r.bar(5);
  r.request(5);
  r.bar(8);
  assert.equal(r.out.applied.length, 0);
  assert.equal(r.trio.showBlock(), null, 'a take plays: muted');
  r.done();
});

ok('the show block reports what the audio is doing, and a flat signal counts flat bars', () => {
  const g = rig();
  audioOn();
  emit(Events.AUDIO_ENERGY, { level: 'high' });
  emit(Events.AUDIO_TEMPO, { bpm: 128, confidence: 0.9 });
  for (let i = 0; i < 6; i++) {
    emit(Events.AUDIO_ONSET, { strength: 0.5, band: 'bass' });
    g.bar(i + 1);
  }
  const s = g.trio.showBlock();
  assert.equal(s.energy, 'high');
  assert.equal(s.bpm, 128);
  assert.equal(s.onsets, 1);
  assert.ok(s.flatBars >= 2, `the held bands read flat (${s.flatBars})`);
  emit(Events.AUDIO_SILENCE_START, { ms: 2000 });
  g.bar(7);
  assert.equal(g.trio.showBlock().silent, true);
  g.done();
});

ok('stage 2: with a spectrum every bar, LOIS judges it — a moving one rides over held bands, a held one burns', () => {
  // the rig's bands are the same every bar (held): on the bands alone the show is flat
  const moving = rig({ spectrum: () => ({ centroid: 0.4, flux: 0.5, flatness: 0.3 }) });
  audioOn();
  emit(Events.AUDIO_ENERGY, { level: 'mid' });
  for (let i = 1; i <= 6; i++) moving.bar(i);
  assert.equal(moving.trio.showBlock().flatBars, 0, 'the spectrum is moving: not a failed show');
  assert.equal(getTrioView().flatBy, 'spectrum');
  const ctx = buildContext({ layers: [], room: {}, audio: 'mic', tier: 't3', show: moving.trio.showBlock() });
  assert.notEqual(rulesReply('lois', ctx, {}).state, 'BURN', 'no BURN on a moving spectrum');
  moving.done();
  const held = rig({ spectrum: () => ({ centroid: 0.4, flux: 0.01, flatness: 0.3 }) });
  audioOn();
  emit(Events.AUDIO_ENERGY, { level: 'mid' });
  for (let i = 1; i <= 8; i++) held.bar(i);
  assert.ok(held.trio.showBlock().flatBars >= 2, 'a held spectrum reads flat');
  assert.equal(getTrioView().flatWhy, 'held');
  const ctx2 = buildContext({ layers: [], room: {}, audio: 'mic', tier: 't3', show: held.trio.showBlock() });
  assert.equal(rulesReply('lois', ctx2, {}).state, 'BURN', 'a held spectrum for two phrases: a failed show');
  held.done();
});

ok('end to end: the context carries the show, the rules conduct, LOIS burns the flat show', () => {
  const g = rig({ tier: 't3' });
  audioOn();
  emit(Events.AUDIO_ENERGY, { level: 'mid' });
  for (let i = 1; i <= 6; i++) g.bar(i);
  const ctx = buildContext({ layers: [], room: {}, audio: 'mic', tier: 't3', show: g.trio.showBlock() });
  const dv = rulesReply('davis', ctx, { seed: 7, bar: 6 });
  assert.ok(dv.route && dv.route.op === 'add', 'Davis proposes');
  assert.notEqual(rulesReply('lois', ctx, {}).state, 'BURN', 'six bars: he gives a flat show a second phrase first');
  g.request(6, dv.route);
  g.bar(7);
  g.bar(8);
  assert.equal(g.out.applied.length, 1);
  const late = buildContext({ layers: [], room: {}, audio: 'mic', tier: 't3', show: g.trio.showBlock() });
  assert.equal(rulesReply('lois', late, {}).state, 'BURN', 'two phrases of a held signal: a failed show');
  g.done();
});

ok('the take records what he did and replays it; a take without conducting is unchanged', () => {
  const rec = createMindRecorder({ getFrame: () => 120 });
  rec.conduct({
    status: 'applied',
    op: ADD,
    delta: { op: 'add', before: null, after: { ...ADD, by: 'davis' } },
    bar: 5,
    landBar: 8,
  });
  rec.conduct({ status: 'dropped', reason: 'owned', op: ADD, bar: 9, landBar: null });
  rec.conduct({ status: 'weird', op: ADD });
  rec.conduct({ status: 'applied', op: { op: 'add', input: 'nope' } });
  const rec2 = rec.finish();
  assert.equal(rec2.conduct.length, 2, 'bad entries are not recorded');
  assert.ok(checkMindRecord(rec2), 'and the record passes its check');
  assert.equal(
    checkMindRecord({ ...rec2, conduct: [[1, 'applied', null, 1, 8, { op: 'add' }, null]] }),
    null,
    'a malformed conducting row fails the whole record',
  );
  const cur = createMindReplay(rec2);
  assert.deepEqual(cur.conductStep(119), []);
  const [a, d] = cur.conductStep(120);
  assert.equal(a.status, 'applied');
  assert.equal(a.landBar, 8);
  assert.equal(d.reason, 'owned');
  cur.seek(0);
  assert.equal(cur.conductStep(200).length, 2, 'a seek re-arms the cursor');
  const plain = createMindRecorder({ getFrame: () => 1 }).finish();
  assert.equal('conduct' in plain, false, 'no conducting: the section is exactly what it was');
});

ok("LOIS's keep-rate moves the threshold he calls a show flat at, and the dev view says so", () => {
  const read = (activity) => {
    const g = rig({ activity });
    audioOn();
    g.bar(1);
    const v = { ...getTrioView(), show: g.trio.showBlock() };
    g.done();
    return v;
  };
  const neutral = read(null);
  assert.equal(neutral.bias, 0);
  assert.ok(Math.abs(neutral.flatBelow - 0.03) < 1e-9, 'no activity read: the base threshold');
  const passing = read({ keeps: 0, rolls: 12 });
  assert.ok(passing.bias > 0.99 && passing.flatBelow > neutral.flatBelow, 'passes pile up: he calls it flat sooner');
  const keeping = read({ keeps: 5, rolls: 12 });
  assert.ok(keeping.bias < -0.99 && keeping.flatBelow < neutral.flatBelow, 'you are keeping: he lets it ride');
  // his brake on Davis (#1483, Matt 2026-10-27; restraint, not caution): passes piling up hold him to safe moves
  assert.equal(passing.brake, true);
  assert.equal(passing.show.brake, true, 'the show block carries his brake to the conductor');
  assert.equal(neutral.brake, false);
  assert.equal('brake' in neutral.show, false);
  assert.equal(keeping.brake, false, 'keeps: the brake is off');
  const broken = rig({ activity: null });
  broken.done();
});

ok('the dev view: tier, what he holds, what waits, the last twelve outcomes newest first; null when stopped', () => {
  const g = rig({ tier: 't4' });
  let pings = 0;
  const off = subscribeTrio(() => {
    pings++;
  });
  audioOn();
  let v = getTrioView();
  assert.equal(v.on, true);
  assert.equal(v.tier, 't4');
  assert.deepEqual(v.owned, []);
  assert.equal(v.log.length, 0);
  g.bar(1);
  g.request(1);
  v = getTrioView();
  assert.deepEqual(
    v.pending,
    { desc: '+ band.mids > render.glow 0.3', landBar: 4 },
    'a proposal waiting for its boundary',
  );
  g.bar(4);
  v = getTrioView();
  assert.equal(v.pending, null);
  assert.equal(v.mine, 1);
  assert.equal(v.routes, DEFAULT_ROUTES.length + 1);
  assert.deepEqual(v.log[0], {
    bar: 1,
    landBar: 4,
    status: 'applied',
    reason: null,
    desc: '+ band.mids > render.glow 0.3',
  });
  g.trio.conductor.touch(['render.scale']);
  g.bar(5);
  assert.deepEqual(getTrioView().owned, ['render.scale']);
  for (let i = 0; i < 20; i++) {
    g.request(8 + i, { op: 'add', input: 'band.air', target: 'render.scale', depth: 0.1 });
  }
  v = getTrioView();
  assert.equal(v.log.length, 12, 'capped at twelve');
  assert.equal(v.log[0].status, 'dropped');
  assert.equal(v.log[0].reason, 'owned', 'newest first');
  assert.ok(pings > 5, 'subscribers hear about it');
  g.done();
  assert.equal(getTrioView(), null, 'stopped: nothing to show');
  off();
});

ok(
  'wired: App starts the trio and tells the personas the show; the MATRIX marks his rows; the take taps the outcomes',
  () => {
    const app = src('../App.jsx');
    assert.match(app, /const trio = startTrio\(\{/);
    assert.match(app, /show: trio\.showBlock\(\)/);
    assert.match(app, /trio\.stop\(\)/);
    assert.match(app, /getTier: \(\) => presence\.contextFor\('davis'\)\.tier/);
    assert.match(src('../panels/stimulus/ModMatrix.jsx'), /route\.by === 'davis'/);
    assert.match(src('../components/PerformanceButton.jsx'), /setConductTap\(\(e\) => rec\.conduct\(e\)\)/);
    const live = src('./trioLive.js');
    assert.ok(!/Math\.random|Date\.now|performance\.now/.test(live), 'no clock or randomness: bars only');
    // every preset target is one the MATRIX can show
    const matrix = src('../panels/stimulus/ModMatrix.jsx');
    const label = matrix.match(/const TARGET_LABEL = \{[^}]*\}/)[0];
    const conduct = src('./mindConduct.js');
    for (const m of conduct.matchAll(/target: '([a-z.A-Z]+)'/g))
      assert.ok(label.includes(`'${m[1]}'`), `${m[1]} is pickable in the MATRIX`);
  },
);

ok('the show block carries the spectrum summary only while audio is live and not silent', () => {
  const SUM = { centroid: 0.4, flux: 0.2, flatness: 0.7 };
  const g = rig({ spectrum: () => SUM });
  audioOn();
  g.bar(1);
  assert.deepEqual(g.trio.showBlock().spectrum, SUM);
  emit(Events.AUDIO_SILENCE_START, { ms: 2000 });
  g.bar(2);
  assert.ok(!('spectrum' in g.trio.showBlock()), 'silent: no key');
  emit(Events.AUDIO_SILENCE_END, {});
  g.bar(3);
  assert.deepEqual(g.trio.showBlock().spectrum, SUM);
  audioOn(); // a new input resets the show
  assert.ok(!('spectrum' in g.trio.showBlock()), 'reset clears it');
  g.done();
  const n1 = rig({ spectrum: () => null });
  audioOn();
  n1.bar(1);
  assert.ok(!('spectrum' in n1.trio.showBlock()), 'null summary: no key');
  n1.done();
  const n2 = rig();
  audioOn();
  n2.bar(1);
  assert.ok(!('spectrum' in n2.trio.showBlock()), 'omitted getSpectrum: no key');
  n2.done();
  const n3 = rig({
    spectrum: () => {
      throw new Error('boom');
    },
  });
  audioOn();
  n3.bar(1);
  assert.ok(!('spectrum' in n3.trio.showBlock()), 'a throw is null');
  n3.done();
});

const MARKS0 = { spectrumMap: 0, spectrumScale: 0, spectrumDisplace: 0, spectrumColour: 0 };
const SPEC = { op: 'spectrum', key: 'scale', value: 0.3 };

ok('a spectrum op lands on the phrase boundary as ONE programmatic write, with a recorded delta', () => {
  const g = rig({ marks: MARKS0 });
  audioOn();
  g.bar(5);
  g.request(5, SPEC);
  g.bar(6);
  g.bar(7);
  assert.deepEqual(g.mk.writes, [], 'nothing yet: it waits for the boundary');
  g.bar(8);
  assert.deepEqual(g.mk.writes, [['spectrumScale', 0.3]], 'one write of the layout key');
  assert.equal(g.st.layoutParams.spectrumScale, 0.3);
  assert.equal(g.st.audioRoutes, null, 'the route table is untouched');
  assert.equal(g.out.applied.length, 1);
  const e = g.out.applied[0];
  assert.deepEqual(e.delta, {
    op: 'spectrum',
    before: { key: 'scale', value: 0 },
    after: { key: 'scale', value: 0.3 },
  });
  assert.equal(e.landBar, 8);
  assert.equal(g.out.taps.length, 1, 'handed to the take recorder');
  assert.deepEqual(getTrioView().marksMine, ['scale'], 'tracked as his');
  assert.deepEqual(
    g.trio.showBlock().marks,
    { map: 0, scale: 0.3, displace: 0, colour: 0 },
    'the block shows the marks',
  );
  g.done();
});

ok('moving that dial afterwards owns it: his mark clears and a later proposal on it is dropped as owned', () => {
  const g = rig({ marks: MARKS0 });
  audioOn();
  g.bar(5);
  g.request(5, SPEC);
  g.bar(8);
  assert.equal(g.out.applied.length, 1);
  emit(Events.LAYOUT_PARAM, { key: 'spectrumScale', value: 0.9 }); // the artist's slider
  assert.deepEqual(getTrioView().marksMine, [], 'no longer his');
  assert.ok(g.trio.showBlock().owned.includes('spectrum.scale'), 'owned in the show block');
  g.request(9, { op: 'spectrum', key: 'scale', value: 0.6 });
  assert.equal(g.out.dropped.length, 1);
  assert.equal(g.out.dropped[0].reason, 'owned');
  g.bar(12);
  assert.equal(g.mk.writes.length, 1, 'no second write');
  // another dial is still his to tune
  g.request(9, { op: 'spectrum', key: 'colour', value: 0.4 });
  g.bar(16);
  assert.deepEqual(g.mk.writes[1], ['spectrumColour', 0.4]);
  g.done();
});

ok('a marks dial the artist locked is owned; one moved while the proposal waits is not overwritten', () => {
  const g = rig({ marks: MARKS0 });
  audioOn();
  g.mk.locked.push('displace');
  g.bar(1);
  assert.ok(g.trio.showBlock().owned.includes('spectrum.displace'), 'a locked dial is owned');
  g.request(1, { op: 'spectrum', key: 'displace', value: 0.4 });
  assert.equal(g.out.dropped.at(-1).reason, 'owned');
  g.request(1, SPEC); // held for bar 4
  emit(Events.LAYOUT_PARAM, { key: 'spectrumScale', value: 0.8 }); // the artist moves it while it waits
  g.bar(4);
  assert.deepEqual(g.mk.writes, [], 'not written over the artist');
  assert.equal(g.out.dropped.at(-1).reason, 'owned');
  g.done();
});

ok('a spectrum op that changes nothing, or has no marks to write, is dropped as stale', () => {
  const g = rig({ marks: MARKS0 });
  audioOn();
  g.bar(1);
  g.request(1, { op: 'spectrum', key: 'scale', value: 0 }); // already 0
  g.bar(4);
  assert.deepEqual(g.mk.writes, []);
  assert.equal(g.out.dropped.at(-1).reason, 'stale');
  g.done();
  const bare = rig(); // no getMarks / setMarkParam wired
  audioOn();
  bare.bar(1);
  bare.request(1, SPEC);
  bare.bar(4);
  assert.equal(bare.out.dropped.at(-1).reason, 'stale');
  assert.ok(!('marks' in bare.trio.showBlock()), 'no marks reader: no key');
  bare.done();
});

ok('the tier gates a spectrum proposal on the bus: t2 is dropped, t3 lands', () => {
  const g = rig({ marks: MARKS0, tier: 't2' });
  audioOn();
  g.bar(1);
  g.request(1, SPEC);
  assert.equal(g.out.dropped.at(-1).reason, 'tier');
  g.ctl.tier = 't3';
  g.request(1, SPEC);
  g.bar(4);
  assert.deepEqual(g.mk.writes, [['spectrumScale', 0.3]]);
  g.done();
});

ok('end to end: with the marks off and a full route table Davis opens one mark by the energy', () => {
  const g = rig({ marks: MARKS0 });
  audioOn();
  emit(Events.AUDIO_ENERGY, { level: 'high' });
  for (let b = 1; b <= 3; b++) g.bar(b);
  const ctx = buildContext({ layers: [], room: {}, audio: 'mic', tier: 't3', show: g.trio.showBlock() });
  // a full route table has nothing for him, so he falls to the marks
  ctx.show.routes = Array.from({ length: 16 }, () => ({ input: 'bass', target: 'render.scale', depth: 0.1 }));
  const reply = rulesReply('davis', ctx, { seed: 2 });
  assert.deepEqual(reply.route, { op: 'spectrum', key: 'displace', value: 0.4 });
  g.request(3, reply.route);
  g.bar(4);
  assert.deepEqual(g.mk.writes, [['spectrumDisplace', 0.4]]);
  g.done();
});

ok(
  'wired: App passes startTrio the spectrum summary AND the marks reader and programmatic writer; the take keeps the row',
  () => {
    const app = src('../App.jsx');
    const call = app.slice(app.indexOf('startTrio({'), app.indexOf('const stopMind'));
    for (const k of ['getSpectrum', 'getMarks', 'setMarkParam']) assert.ok(call.includes(`${k}:`), k);
    assert.ok(
      /setMarkParam: \(key, value\) => useStore\.getState\(\)\.setLayoutParam\(key, value, \{ skipUndo: true \}\)/.test(
        call,
      ),
    ); // #2095: his marks write never lands on the artist's undo stack
    const g = rig({ marks: MARKS0 });
    audioOn();
    g.bar(1);
    g.request(1, SPEC);
    g.bar(4);
    const rec = createMindRecorder({ getFrame: () => 10 });
    g.out.taps.forEach((e) => rec.conduct(e));
    const fin = rec.finish();
    assert.equal(fin.conduct.length, 1, 'the spectrum outcome is recorded');
    assert.equal(fin.conduct[0][5].op, 'spectrum');
    assert.equal(fin.conduct[0][6].op, 'spectrum');
    assert.ok(checkMindRecord(fin), 'and the record passes its check');
    g.done();
  },
);

ok('#1841 the show block carries the wet shed line only while the field is not whole', () => {
  const g = rig({ wet: { mode: 'degraded', shed: 'perfTier1' } });
  audioOn();
  for (let i = 1; i <= 4; i++) g.bar(i);
  assert.deepEqual(g.trio.showBlock().wet, { mode: 'degraded', shed: 'perfTier1' }, 'the shed line, named');
  g.done();
  const whole = rig({ wet: null });
  audioOn();
  for (let i = 1; i <= 4; i++) whole.bar(i);
  assert.ok(!('wet' in whole.trio.showBlock()), 'a whole field: the line is absent, not zero');
  whole.done();
  const unwired = rig();
  audioOn();
  for (let i = 1; i <= 4; i++) unwired.bar(i);
  assert.ok(!('wet' in unwired.trio.showBlock()), 'no getter wired: no line');
  unwired.done();
});

// ── #2096: one throw from the take recorder must not null the conduct tap ──
ok('a tap that throws once still receives the next announce; tapErrors counts; the trio carries on', () => {
  const g = rig();
  audioOn();
  const calls = [];
  setConductTap((e) => {
    calls.push(e);
    if (calls.length === 1) throw new Error('recorder hiccup');
  });
  const realError = console.error;
  const logged = [];
  console.error = (...a) => logged.push(a.map(String).join(' '));
  try {
    g.bar(5);
    g.request(5);
    g.bar(6);
    g.bar(7);
    g.bar(8); // first announce (applied): the tap throws
    assert.equal(calls.length, 1, 'the tap saw the first announce');
    g.request(9, { op: 'add', input: 'band.air', target: 'render.scale', depth: 0.2 });
    g.bar(10);
    g.bar(11);
    g.bar(12); // second announce: a tap that survived the throw hears it
  } finally {
    console.error = realError;
  }
  assert.equal(calls.length, 2, 'the tap is still wired after it threw once');
  assert.equal(getTrioView().tapErrors, 1, 'the failure is counted on the DEV view');
  assert.equal(logged.filter((l) => l.includes('[trio] conduct tap')).length, 1, 'one log line per failure');
  assert.equal(g.out.applied.length, 2, 'the trio itself never stopped: both routes applied and announced');
  assert.equal(getTrioView().log.length, 2, 'and both are in the log');
  g.done();
});

// ── #2093: a clock restart (REC) must not strand the held proposal, the phrase ledger or the cooldown ──
ok('a clock restart drops the held proposal as stale once, and a fresh proposal lands on the new count', () => {
  const g = rig();
  audioOn();
  g.bar(5);
  g.request(5);
  for (let b = 6; b <= 8; b++) g.bar(b); // one applied edit (phrase 8)
  assert.equal(g.out.applied.length, 1);
  for (let b = 9; b <= 40; b++) g.bar(b);
  g.request(40, { op: 'add', input: 'band.air', target: 'render.scale', depth: 0.2 }); // held for bar 44
  assert.deepEqual(getTrioView().pending && getTrioView().pending.landBar, 44);
  g.trio.conductor.touch(['render.alpha']); // the artist's ownership must survive a restart
  const droppedBefore = g.out.dropped.length;
  // REC restarts the scene: the bar counter starts again from 0
  g.bar(0);
  g.bar(1);
  g.bar(2);
  const stale = g.out.dropped.slice(droppedBefore).filter((e) => e.reason === 'stale');
  assert.equal(stale.length, 1, 'the stranded proposal is announced as dropped / stale exactly once');
  assert.equal(getTrioView().pending, null, 'and it no longer blocks new proposals');
  g.request(2, { op: 'add', input: 'band.air', target: 'render.scale', depth: 0.2 }); // a fresh valid proposal, new count
  assert.equal(
    getTrioView().pending && getTrioView().pending.landBar,
    4,
    'accepted, for the next phrase boundary of the new count',
  );
  g.bar(3);
  g.bar(4);
  assert.equal(g.out.applied.length, 2, 'it lands at bar 4, not 204 bars later');
  assert.equal(g.out.applied[1].landBar, 4);
  assert.deepEqual(g.trio.conductor.owned(2), [], 'ownership stamps are old numbers: a restart clears them (#2092)');
  g.done();
});

ok(
  'a clock restart clears the old phrase ledger, cooldown and ownership stamps (rebase) but keeps the revert count',
  () => {
    const g = rig();
    audioOn();
    const c = g.trio.conductor;
    c.touch(['render.alpha']);
    c.commit(8); // phrase of bar 8 has had its edit
    assert.equal(
      c.consider(ADD, { bar: 5, tier: 't3' }).landBar,
      12,
      'the old ledger pushes a bar-5 proposal past phrase 8',
    );
    c.revert(200);
    c.revert(200);
    c.revert(200); // enough reverts to start a cool-down at bar 200
    assert.equal(c.cooling(201), true);
    c.rebase();
    assert.equal(c.cooling(1), false, 'the cooldown is gone');
    assert.equal(c.consider(ADD, { bar: 5, tier: 't3' }).landBar, 8, 'the ledger is clear: bar 5 lands on 8 again');
    assert.deepEqual(c.owned(), [], 'ownership stamps are cleared too: the old count must not stretch ownership');
    g.done();
  },
);

// #2092 PR 2 — OWNERSHIP EXPIRES (Matt's Ruling, 2026-11-11): a target lapses OWN_PHRASES (8 phrases = 32 bars) after the
// artist's LAST touch; each new touch restarts the count. (PR 1 pinned the old monotonic behaviour; this replaces it.)
ok('ownership expires 8 phrases (32 bars) after the last touch, and a proposal on it then goes through', () => {
  assert.equal(OWN_PHRASES, 8);
  assert.equal(OWN_BARS, 32);
  assert.equal(OWN_BARS, OWN_PHRASES * PHRASE_BARS);
  const g = rig();
  audioOn();
  const targets = Object.keys(DIAL_FOR_TARGET);
  assert.ok(targets.length >= 12, 'the dial map reaches the 8 route targets and the 4 spectrum dials');
  for (const t of targets) emit(Events.LAYOUT_PARAM, { key: DIAL_FOR_TARGET[t][0], value: 0.5 }); // touched at bar 0
  assert.deepEqual(g.trio.conductor.owned(0), [...targets].sort(), 'one touch of one dial per target owns every one');
  for (let b = 1; b <= OWN_BARS - 1; b++) g.bar(b);
  assert.deepEqual(g.trio.conductor.owned(OWN_BARS - 1), [...targets].sort(), 'bar 31: still owned');
  g.bar(OWN_BARS);
  assert.deepEqual(g.trio.conductor.owned(OWN_BARS), [], 'bar 32: every one has lapsed');
  assert.deepEqual(getTrioView().owned, [], 'the DEV view agrees');
  assert.equal(getTrioView().ownable, ownableTargets().length, 'the ownable count is unchanged');
  // every target is back in Davis's reach: the conductor no longer drops a proposal as owned
  for (const t of targets) {
    const spectrumKey = Object.keys(SPECTRUM_PARAMS).find((k) => `spectrum.${k}` === t);
    const op = spectrumKey
      ? { op: 'spectrum', key: spectrumKey, value: 1 }
      : t.startsWith('param.')
        ? { op: 'param', key: t.slice('param.'.length), value: 1 }
        : { op: 'add', input: 'band.mids', target: t, depth: routeDepthRange(t).max / 2 };
    assert.equal(g.trio.conductor.consider(op, { bar: OWN_BARS, tier: 't3' }).ok, true, `${t}: reachable after expiry`);
  }
  // and end to end: a held proposal on a lapsed target lands (it is no longer dropped as owned)
  g.request(OWN_BARS, {
    op: 'add',
    input: 'band.mids',
    target: 'render.scale',
    depth: routeDepthRange('render.scale').max / 2,
  });
  assert.equal(getTrioView().pending && getTrioView().pending.landBar, OWN_BARS + PHRASE_BARS);
  g.done();
});

ok('a new touch restarts the count; owned is read at the bar asked about', () => {
  const c = createConductor();
  const ADD_GLOW = { op: 'add', input: 'band.mids', target: 'render.glow', depth: 0.2 };
  c.touch(['render.glow'], 10);
  assert.deepEqual(c.owned(41), ['render.glow'], '31 bars after the touch: owned');
  assert.deepEqual(c.owned(42), [], 'exactly OWN_BARS after: lapsed');
  c.touch(['render.glow'], 30); // touched again 20 bars later
  assert.deepEqual(
    c.owned(61),
    ['render.glow'],
    'the second touch restarted the count (bar 10 + 32 would have lapsed)',
  );
  assert.equal(c.isOwned('render.glow', 61), true);
  assert.deepEqual(c.consider(ADD_GLOW, { bar: 61, tier: 't3' }), { ok: false, reason: 'owned' });
  assert.deepEqual(c.owned(62), [], 'bar 30 + 32: lapsed');
  assert.equal(c.consider(ADD_GLOW, { bar: 62, tier: 't3' }).ok, true);
  c.touch('render.nope', 62);
  assert.deepEqual(c.owned(62), [], 'junk is still not owned');
});

ok('a stamp in the future (the counter went backwards, nobody rebased) lapses, never extends', () => {
  const c = createConductor();
  c.touch(['render.glow'], 100);
  assert.deepEqual(c.owned(3), [], 'bar 3 is before the touch: not owned');
  assert.deepEqual(c.owned(100), ['render.glow']);
});

ok('a touch with no bar never lapses (the callers that do not know the bar keep the old behaviour)', () => {
  const c = createConductor();
  c.touch(['render.glow']);
  assert.deepEqual(c.owned(10000), ['render.glow']);
});

ok('a locked marks dial stays owned for as long as it is locked, however many bars pass', () => {
  const g = rig({ marks: MARKS0 });
  audioOn();
  g.mk.locked.push('displace');
  g.bar(1);
  for (let b = 2; b <= 3 * OWN_BARS; b++) g.bar(b);
  assert.ok(g.trio.showBlock().owned.includes('spectrum.displace'), 'still owned long past OWN_BARS');
  g.request(3 * OWN_BARS, { op: 'spectrum', key: 'displace', value: 0.4 });
  assert.equal(g.out.dropped.at(-1).reason, 'owned');
  g.mk.locked.length = 0; // unlocked: nothing was ever touched by hand, so it is Davis's again
  assert.ok(!g.trio.showBlock().owned.includes('spectrum.displace'), 'unlocked: no longer owned');
  g.done();
});

ok('the DEV view counts owned against ownable', () => {
  const g = rig();
  audioOn();
  const ownable = ownableTargets();
  assert.ok(ownable.length > Object.keys(DIAL_FOR_TARGET).length, 'some targets are ownable only by a route edit');
  assert.equal(getTrioView().ownable, ownable.length, 'the view carries the ownable count');
  assert.equal(getTrioView().owned.length, 0, 'nothing owned before a touch');
  emit(Events.LAYOUT_PARAM, { key: 'breath', value: 0.4 });
  emit(Events.LAYOUT_PARAM, { key: 'spectrumScale', value: 0.7 });
  g.bar(1);
  assert.deepEqual(getTrioView().owned, ['render.breath', 'spectrum.scale']);
  assert.equal(getTrioView().ownable, ownable.length);
  g.done();
});

// #2092 PR 3 — THE RESET IS THE HAND-BACK (Matt's Ruling, 2026-11-17): the existing double-tap reset hands the dial
// back to Davis at once. The reset rides layout:param with `reset: true` (RangeRow -> onChange(default, { reset })).
ok('a double-tap reset hands the dial back at once: a proposal on it goes through on the same bar', () => {
  const g = rig();
  audioOn();
  emit(Events.LAYOUT_PARAM, { key: 'audioScaleMod', value: 1.2 }); // the artist's hand: owned
  g.bar(1);
  assert.deepEqual(g.trio.conductor.owned(1), ['render.scale']);
  emit(Events.LAYOUT_PARAM, { key: 'audioScaleMod', value: 0.45, reset: true }); // the double-tap reset
  assert.deepEqual(g.trio.conductor.owned(1), [], 'released at once, long before OWN_BARS');
  assert.deepEqual(getTrioView().owned, [], 'the DEV view agrees');
  const op = { op: 'add', input: 'band.mids', target: 'render.scale', depth: routeDepthRange('render.scale').max / 2 };
  assert.equal(g.trio.conductor.consider(op, { bar: 1, tier: 't3' }).ok, true, 'back in his reach');
  // a later drag owns it again — the hand-back is not a lock-out
  emit(Events.LAYOUT_PARAM, { key: 'audioScaleMod', value: 0.9 });
  assert.deepEqual(g.trio.conductor.owned(1), ['render.scale']);
  g.done();
});
ok('a reset releases only that dial; a dial never touched is unaffected; one that was not owned stays unowned', () => {
  const g = rig();
  audioOn();
  emit(Events.LAYOUT_PARAM, { key: 'breath', value: 0.4 });
  emit(Events.LAYOUT_PARAM, { key: 'squash', value: 0.4 });
  emit(Events.LAYOUT_PARAM, { key: 'breath', value: 0, reset: true });
  assert.deepEqual(g.trio.conductor.owned(0), ['param.squash', 'render.squash'], 'only breath was handed back');
  emit(Events.LAYOUT_PARAM, { key: 'audioSwell', value: 1, reset: true }); // reset of a dial nobody owned
  assert.deepEqual(g.trio.conductor.owned(0), ['param.squash', 'render.squash']);
  emit(Events.LAYOUT_PARAM, { key: 'count', value: 40, reset: true }); // not a conducting dial: no effect
  assert.deepEqual(g.trio.conductor.owned(0), ['param.squash', 'render.squash']);
  g.done();
});
ok('a locked marks dial stays owned through a reset (the lock owns it, not the touch)', () => {
  const g = rig({ marks: MARKS0 });
  audioOn();
  g.mk.locked.push('displace');
  emit(Events.LAYOUT_PARAM, { key: 'spectrumDisplace', value: 0.6 });
  emit(Events.LAYOUT_PARAM, { key: 'spectrumDisplace', value: 0, reset: true });
  g.bar(1);
  assert.ok(g.trio.showBlock().owned.includes('spectrum.displace'), 'still owned: it is locked');
  g.request(1, { op: 'spectrum', key: 'displace', value: 0.4 });
  assert.equal(g.out.dropped.at(-1).reason, 'owned');
  g.done();
});
ok('the reset path is wired: RangeRow flags its double-tap, and every conducting dial with a reset forwards it', () => {
  assert.match(src('../components/RangeRow.jsx'), /onChange\(defaultValue, \{ reset: true \}\)/);
  for (const [file, keys] of [
    ['../panels/stimulus/ReactivityControls.jsx', ['audioScaleMod', 'audioAlphaMod', 'audioSwell']],
    ['../panels/stimulus/SpectrumMarks.jsx', ['a.key']],
  ]) {
    const text = src(file);
    for (const k of keys) assert.ok(text.includes('how?.reset'), `${file} forwards the reset for ${k}`);
  }
  for (const file of [
    '../panels/layout/AppearanceSliders.jsx',
    '../panels/layout/HypeSliders.jsx',
    '../panels/layout/AccumFamily.jsx',
  ])
    assert.match(src(file), /const set = \(key, value, how\)/, `${file}: set() forwards the reset`);
  assert.match(src('../panels/layout/AppearanceSliders.jsx'), /set\('squash', v, how\)/);
  assert.match(src('../panels/layout/HypeSliders.jsx'), /set\('breath', v, how\)/);
});

ok('a hand-back announces on the bus and reaches the take; a reset of a dial nobody owned announces nothing', () => {
  const g = rig();
  audioOn();
  const bus = [];
  const taps = [];
  const off = on(Events.TRIO_HANDBACK, (e) => bus.push(e));
  setHandbackTap((e) => taps.push(e));
  try {
    emit(Events.LAYOUT_PARAM, { key: 'audioScaleMod', value: 1.2 });
    g.bar(3);
    emit(Events.LAYOUT_PARAM, { key: 'audioScaleMod', value: 0.45, reset: true });
    assert.deepEqual(bus, [{ targets: ['render.scale'], bar: 3 }]);
    assert.deepEqual(taps, bus);
    emit(Events.LAYOUT_PARAM, { key: 'audioSwell', value: 1, reset: true }); // never owned
    assert.equal(bus.length, 1, 'nothing was handed back');
    // into a take, and the record checks; none = the file it always was
    const rec = createMindRecorder({ getFrame: () => 40 });
    rec.handback(taps[0]);
    const out = rec.finish();
    assert.deepEqual(out.handbacks, [[40, 3, ['render.scale']]]);
    assert.ok(checkMindRecord(out));
    assert.equal(checkMindRecord({ ...out, handbacks: [[40, 3, []]] }), null, 'an empty hand-back fails closed');
    assert.equal('handbacks' in createMindRecorder().finish(), false);
  } finally {
    off();
    setHandbackTap(null);
  }
  assert.match(src('../components/PerformanceButton.jsx'), /setHandbackTap\(\(e\) => rec\.handback\(e\)\)/);
  g.done();
});

ok('a model is not shown the engine rule: the context goes to both without `show.left`', () => {
  const ctx = { show: { energy: 'low', left: ['render.glow'] }, stage: 1 };
  assert.deepEqual(forModel(ctx), { show: { energy: 'low' }, stage: 1 });
  assert.deepEqual(ctx.show.left, ['render.glow'], 'the rules still read it');
  const plain = { show: { energy: 'low' } };
  assert.equal(forModel(plain), plain);
  assert.match(src('./mindApple.js'), /context: forModel\(context\)/);
  assert.match(src('./megamindVoice.mjs'), /JSON\.stringify\(forModel\(context\)\)/);
});

console.log(`trioLive.selfcheck: ${n} checks passed`);
