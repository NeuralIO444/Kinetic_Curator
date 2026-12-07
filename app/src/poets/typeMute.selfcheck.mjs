// typeMute.selfcheck.mjs — TYPE OFF (#2675): the poem row's display mute for stage type.
//
// Matt's request (2026-12-06): a toggle beside the type tools that turns ALL stage type off.
// The laws this suite pins, on the real store, the real buildPlacements, the real live resolver
// and the real take recorder:
//   1. the toggle is session/display state only — it writes no layoutParams, no undo step, no
//      take scene key and no project document key; the standing form is never touched by it;
//   2. the gate lives on the PRESENTATION side of the resolver's output (withoutStageType,
//      applied by the live loop to the layers it presents): while muted, the presented stage
//      carries ZERO type glyphs (no `field-` items) in every mode tried, mirrored or not,
//      plate or plain — and every non-type item is exactly the unmuted build's own object;
//   3. the mute NEVER rides the recorded frame input: a frame the performer plays while
//      muted records through createInputLog / the performance recorder with no trace of
//      the flag, the take verifies against its own checkpoints, and replaying it renders
//      type exactly as the poem record stands (QA finding on the first build: the flag
//      used to be stamped on the resolver input, which IS the recorded stream — a take
//      recorded while muted replayed typeless forever);
//   4. the poem system keeps running underneath: deals still land forms while muted, and
//      un-muting resumes the live form as it then stands, byte-identical to the never-muted build;
//   5. the chip in PoemRow.jsx is wired to the store action (source pin, the treatmentBus pattern).
import assert from 'node:assert';
import fs from 'node:fs';
import { useStore } from '../state/store.js';
import { buildPlacements } from '../engine/buildPlacements.js';
import { createLiveResolver, withoutStageType } from '../gl/liveResolve.mjs';
import { createInputLog, replayInputs } from '../engine/kernel/replay/inputLog.js';
import { createPerformanceRecorder, verifyPerformance } from '../gl/performanceFile.mjs';
import { fieldFormForDeal } from './fieldForm.js';
import { mkRng } from '../engine/prng.js';
import { serializeProject } from '../state/projectDocument.js';
import { SCENE_KEYS } from '../gl/playback.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const S = () => useStore.getState();
const BASE = S();
const standing = fieldFormForDeal({ poetId: 'teijo', pieceId: 't3' }, mkRng(3));
assert.ok(standing && standing.stamps.length > 0, 'fixture: a form stands');

function reset(extra = {}) {
  useStore.setState({
    layoutParams: { ...BASE.layoutParams, composition: 'raster', fieldForm: standing },
    lockedParams: {},
    poemDeal: 0,
    typeMuted: false,
    historyUndoStack: [],
    historyRedoStack: [],
    ...extra,
  });
}

const CAPS = { maxCount: 420, maxCountMirrored: 360, maxParticles: 200, allowMirror: true };
const ASSETS = [
  { id: 'a', weight: 'heavy' },
  { id: 'b', weight: 'medium' },
];
const PALETTE = { swatches: ['#111111', '#222222', '#333333', '#444444'] };
const PARAMS = {
  mode: 'grid',
  composition: 'raster',
  count: 40,
  scale: [0.4, 0.8],
  rotate: [0, 45],
  alpha: [60, 100],
  jitter: 10,
  density: 100,
  zTiers: 1,
  bleed: false,
  mirror: 'off',
  overlap: true,
  displacement: 0,
  noiseFreq: 0.005,
  noiseSpeed: 0.5,
  fieldForm: standing,
};
const build = (over = {}) =>
  buildPlacements({ layoutParams: PARAMS, seed: 7, activeAssets: ASSETS, palette: PALETTE, caps: CAPS, canvasW: 1000, canvasH: 700, ...over }).items;
// The presentation gate, exactly as the live loop applies it: resolved layers in, presented layers out.
const present = (items) => withoutStageType([{ items }])[0].items;
const fieldItems = (items) => items.filter((it) => String(it.key).startsWith('field-'));
const nonField = (items) => items.filter((it) => !String(it.key).startsWith('field-'));
const countField = (layers) => layers.reduce((acc, l) => acc + fieldItems(l.items || []).length, 0);

function liveInput(over = {}) {
  const st = S();
  return {
    loopTimeMs: 0,
    dtSec: 1 / 60,
    lockedParams: {},
    batchPaused: false,
    focusSwap: false,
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
    userPalettes: [],
    customAssets: [],
    assetWeightOverrides: {},
    quality: 'balanced',
    canvasW: 1000,
    canvasH: 700,
    layers: st.layers,
    activeLayerId: st.activeLayerId,
    layerSnapshots: st.layerSnapshots,
    seed: st.seed,
    seedOffsets: st.seedOffsets,
    paletteId: st.paletteId,
    paletteOverrides: st.paletteOverrides,
    layoutParams: st.layoutParams,
    caGrid: st.caGrid,
    enabledAssets: st.enabledAssets,
    shapeLevels: st.shapeLevels,
    ...over,
  };
}

// ── 1. The store: session-only display state ─────────────────────────────
ok('store: typeMuted defaults off; toggle flips it and touches nothing else', () => {
  reset();
  assert.equal(S().typeMuted, false);
  const lp = S().layoutParams;
  S().toggleTypeMute();
  assert.equal(S().typeMuted, true);
  assert.equal(S().layoutParams, lp, 'the mute writes no layoutParams — the form stands exactly');
  assert.deepEqual(S().layoutParams.fieldForm, standing);
  assert.equal(S().historyUndoStack.length, 0, 'a display mute is not an undoable document edit');
  S().toggleTypeMute();
  assert.equal(S().typeMuted, false, 'toggling back restores the resting state');
});

ok('store: setTypeMuted is aimed and a no-op write does not land', () => {
  reset();
  S().setTypeMuted(true);
  assert.equal(S().typeMuted, true);
  const lp = S().layoutParams;
  const undoDepth = S().historyUndoStack.length;
  S().setTypeMuted(true);
  assert.equal(S().typeMuted, true, 'setting the standing value keeps it');
  assert.equal(S().layoutParams, lp, 'and writes no document state');
  assert.equal(S().historyUndoStack.length, undoDepth, 'and pushes no undo step');
  S().setTypeMuted(false);
  assert.equal(S().typeMuted, false);
});

ok('store: the mute lands with no poem standing (it is the stage’s mute, not one poem’s)', () => {
  const { fieldForm, ...noForm } = BASE.layoutParams;
  reset({ layoutParams: noForm });
  S().toggleTypeMute();
  assert.equal(S().typeMuted, true);
});

ok('takes/presets/documents: the mute rides none of them', () => {
  assert.ok(!SCENE_KEYS.includes('typeMuted'), 'not a take scene key');
  reset();
  S().setTypeMuted(true);
  const doc = serializeProject(S());
  assert.ok(!('typeMuted' in doc), 'the project document carries no mute');
  assert.deepEqual(doc.layoutParams.fieldForm, standing, 'the poem record itself is serialized untouched');
});

// ── 2. The presentation gate: zero type glyphs while off, in any mode ────
ok('buildPlacements: unmuted, every stamp of the standing form reaches the stage', () => {
  const items = build();
  assert.equal(fieldItems(items).length, standing.stamps.length);
});

ok('presentation: muted, ZERO type glyphs — and every other item is exactly the unmuted build’s', () => {
  const on = build();
  const off = present(on);
  assert.equal(fieldItems(off).length, 0, 'no field items in the presented frame while muted');
  assert.deepEqual(off, nonField(on), 'the filter removes type and nothing else: every other item is the unmuted build’s own');
});

ok('presentation: the mute holds across modes and under mirroring', () => {
  for (const mode of ['grid', 'scatter', 'radial', 'phyllo', 'spiral']) {
    const off = present(build({ layoutParams: { ...PARAMS, mode } }));
    assert.equal(fieldItems(off).length, 0, `mode ${mode}: zero type glyphs while muted`);
    const on = build({ layoutParams: { ...PARAMS, mode } });
    assert.ok(fieldItems(on).length > 0, `mode ${mode}: type stands while unmuted`);
  }
  const mirroredOff = present(build({ layoutParams: { ...PARAMS, mirror: 'xy' } }));
  assert.equal(fieldItems(mirroredOff).length, 0, 'mirrored: no originals and no reflections of type');
  const mirroredOn = build({ layoutParams: { ...PARAMS, mirror: 'xy' } });
  assert.ok(fieldItems(mirroredOn).length > standing.stamps.length, 'mirrored unmuted: reflections stand (the mute is what removed them)');
});

ok('presentation: a plate form is muted too — no stamps reach the presented stage', () => {
  // A real plate: Whittier dealt under the plate discipline (the door refuses a plate flag on any other form).
  const plate = fieldFormForDeal({ poetId: 'greenleaf', pieceId: 'g1', plate: true }, mkRng(3));
  assert.ok(plate?.plate === true, 'fixture: a plate form stands');
  const on = build({ layoutParams: { ...PARAMS, fieldForm: plate } });
  assert.ok(fieldItems(on).length > 0, 'plate stands unmuted');
  const off = present(on);
  assert.equal(fieldItems(off).length, 0, 'muted: the plate’s glyphs are filtered from the presented frame');
  assert.deepEqual(off, nonField(on), 'and nothing but the plate’s glyphs is removed');
});

// ── 3. The system underneath runs on; un-muting resumes the live form ────
ok('underneath: a poem dealt while muted stands ready and shows, exactly, when the mute lifts', () => {
  reset();
  S().setTypeMuted(true);
  S().redealPoem();
  const dealtWhileMuted = S().layoutParams.fieldForm;
  assert.ok(dealtWhileMuted, 'the deal still lands while muted');
  assert.notEqual(dealtWhileMuted.pieceId, standing.pieceId, 'and it is a fresh poem, not the muted one held back');
  const mutedPresent = present(build({ layoutParams: { ...PARAMS, fieldForm: dealtWhileMuted } }));
  assert.equal(fieldItems(mutedPresent).length, 0, 'the freshly dealt poem is unseen while muted');
  S().setTypeMuted(false);
  const resumed = build({ layoutParams: { ...PARAMS, fieldForm: dealtWhileMuted } });
  assert.equal(fieldItems(resumed).length, dealtWhileMuted.stamps.length, 'lifting the mute shows the poem as it then stands');
});

// ── 4. The live path: the resolver resolves the poem; the loop presents it muted ──
ok('live resolver: the resolved frame carries the poem; the presentation filter renders zero type glyphs', () => {
  reset();
  const input = liveInput();
  assert.ok(!('typeMuted' in input), 'the frame input carries no mute — that object is the recorded stream');
  const onLayers = createLiveResolver().resolveLayers(input);
  assert.ok(countField(onLayers) > 0, 'the resolver resolves the poem exactly as the record stands');
  const offLayers = withoutStageType(onLayers);
  assert.equal(countField(offLayers), 0, 'presented while muted: the live stage renders zero type glyphs');
});

ok('liveLoop.mjs: the loop applies the presentation filter while muted and stamps nothing on the input (source pin)', () => {
  const src = fs.readFileSync(new URL('../gl/liveLoop.mjs', import.meta.url), 'utf8');
  assert.match(src, /if \(s\.typeMuted\) resolved = withoutStageType\(resolved\)/, 'the loop filters the resolved frame while the mute stands');
  assert.ok(!/typeMuted:\s*true/.test(src), 'the loop never stamps the mute onto the resolver frame input');
});

// ── 5. The take: a muted frame records no mute and replays with type ─────
ok('input log: a frame played while muted records no mute and replays with the poem standing', () => {
  reset();
  S().setTypeMuted(true); // the performer is muted while these frames play
  const log = createInputLog();
  log.record(liveInput());
  log.record(liveInput({ loopTimeMs: 1000 / 60 }));
  const finished = log.finish();
  assert.ok(!JSON.stringify(finished).includes('typeMuted'), 'the recorded input stream carries no trace of the mute');
  const replayed = [...replayInputs(finished)];
  assert.equal(replayed.length, 2);
  for (const frame of replayed) assert.ok(!('typeMuted' in frame), 'no replayed frame carries the mute');
  const layers = createLiveResolver().resolveLayers(replayed[replayed.length - 1]);
  assert.ok(countField(layers) > 0, 'the replay renders type exactly as the poem record stands');
});

ok('performance file: a take recorded while muted carries no mute, verifies, and replays with type', () => {
  reset();
  S().setTypeMuted(true); // the performer records this take while muted
  const resolver = createLiveResolver();
  const recorder = createPerformanceRecorder({ checkpointEvery: 1 });
  for (let f = 0; f < 3; f++) {
    const input = liveInput({ loopTimeMs: (f * 1000) / 60 });
    assert.ok(!('typeMuted' in input), 'the loop’s frame input carries no mute');
    recorder.onInput(input);
    const output = resolver.resolveLayers(input);
    assert.equal(countField(withoutStageType(output)), 0, 'the live stage presented this frame muted');
    recorder.onOutput(output);
  }
  const perf = recorder.finish();
  assert.ok(!JSON.stringify(perf.inputs).includes('typeMuted'), 'the take’s input log carries no mute');
  const verdict = verifyPerformance(perf);
  assert.equal(verdict.ok, true, 'the take verifies against its own checkpoints (the recorded outputs are the unmuted frames)');
  const replayResolver = createLiveResolver();
  let lastLayers = null;
  for (const frame of replayInputs(perf.inputs)) lastLayers = replayResolver.resolveLayers(frame);
  assert.ok(countField(lastLayers) > 0, 'replaying the take renders type as the poem record stands');
});

// ── 6. The chip: PoemRow carries the toggle, wired to the store ──────────
ok('PoemRow.jsx: a TYPE OFF chip rides the row, wired to toggleTypeMute and reading typeMuted', () => {
  const src = fs.readFileSync(new URL('../components/PoemRow.jsx', import.meta.url), 'utf8');
  assert.match(src, /toggleTypeMute/, 'the row calls the store action');
  assert.match(src, /typeMuted/, 'the row reads the mute state');
  assert.match(src, />\s*type off\s*</, 'the chip is labelled “type off”');
  assert.match(src, /aria-pressed=\{typeMuted\}/, 'the chip reports its pressed state');
});

console.log(`typeMute.selfcheck: ${n} checks passed`);
