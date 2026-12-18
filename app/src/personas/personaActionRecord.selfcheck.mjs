// node src/personas/personaActionRecord.selfcheck.mjs
// #2362 slice 1 (the spec's ruling 3) — the attributed action record: every persona adjustment that
// actually executes lands in the take as [frame, persona, parameter, before, after]. Records only:
// (a) a driven deal with persona adjustments produces attributed entries; (b) a take with no persona
// adjustments carries no section and the deal is byte-identical with the tap on or off; (c) entries
// validate against the record's fail-closed shape check, and malformed ones never reach the tap.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PERSONA_ACTION_RECORD_VERSION,
  PERSONA_ACTION_MAX,
  setPersonaActionTap,
  setPersonaContextProvider,
  notePersonaAction,
  createPersonaActionRecorder,
  checkPersonaActionRecord,
} from './personaActionRecord.mjs';
import { useStore } from '../state/store.js';
import { resetDirector } from '../curator/director.js';
import { fieldFormForDeal } from '../poets/fieldForm.js';
import { mkRng } from '../engine/prng.js';
import { observeFormation, getPinTraits, resetFormation } from '../curator/formationLive.js';
import { fertilityField, FORM_HOLD_FRAMES } from '../curator/formation.js';
import { BAND_NORMAL } from '../curator/stress.js';
import { TRAIT_DEFAULTS } from '../engine/creature.js';
import { packPerformance, unpackPerformance, PERFORMANCE_FORMAT, PERFORMANCE_VERSION } from '../gl/performanceFile.mjs';
import { INPUT_LOG_VERSION } from '../engine/kernel/replay/inputLog.js';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const okAsync = async (name, fn) => {
  await fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

// ── the recorder and the shape check ────────────────────────────────────────────────────────────────
ok('recorder: rows carry frame, persona, parameter, before → after; finish is the section', () => {
  let frame = 0;
  const rec = createPersonaActionRecorder({ getFrame: () => frame });
  frame = 12;
  rec.update({ persona: 'lois', parameter: 'density', before: 40, after: 65 });
  frame = 30;
  rec.update({ persona: 'davis', parameter: 'trait.spread', before: 0, after: -7.1234567 });
  rec.update({ persona: 'davis', parameter: 'route:beat>marks.density', before: null, after: 0.5 });
  const section = rec.finish();
  assert.equal(section.version, PERSONA_ACTION_RECORD_VERSION);
  assert.deepEqual(section.actions, [
    [12, 'lois', 'density', 40, 65],
    [30, 'davis', 'trait.spread', 0, -7.123457],
    [30, 'davis', 'route:beat>marks.density', null, 0.5],
  ]);
  assert.equal(checkPersonaActionRecord(section), section, 'a recorded section validates');
});

ok('context: a row carries the persona-domain stage context; domain law and rounding hold at the record', () => {
  const rec = createPersonaActionRecorder({ getFrame: () => 4 });
  rec.update({
    persona: 'lois',
    parameter: 'density',
    before: 40,
    after: 65,
    context: { density: 40, population: 120, typeCrowding: 0.1234567, shimmer: 0.9, bogus: 1, compositionPressure: NaN },
  });
  rec.update({ persona: 'davis', parameter: 'trait.wing', before: 1, after: 2, context: { density: 40, shimmer: 0.25 } });
  rec.update({ persona: 'lois', parameter: 'count', before: 1, after: 2, context: { shimmer: 0.9 } }); // nothing in her domain
  rec.update({ persona: 'lois', parameter: 'scale', before: 1, after: 2 });
  const section = rec.finish();
  assert.deepEqual(section.actions, [
    [4, 'lois', 'density', 40, 65, { density: 40, typeCrowding: 0.123457, population: 120 }],
    [4, 'davis', 'trait.wing', 1, 2, { shimmer: 0.25 }],
    [4, 'lois', 'count', 1, 2],
    [4, 'lois', 'scale', 1, 2],
  ]);
  assert.equal(checkPersonaActionRecord(section), section, 'a context-bearing section validates');
  assert.equal(checkPersonaActionRecord({ version: 1, actions: [[3, 'lois', 'density', 1, 2]] }) !== null, true, 'a v1 take still reads');
  const again = rec.finish();
  again.actions[0][5].density = 999;
  assert.equal(rec.finish().actions[0][5].density, 40, 'the finished section is a copy (the record is not aliased)');
});

ok('context: the provider fills a note that carries none; a note that carries its own keeps it; a throwing provider is harmless', () => {
  const rec = createPersonaActionRecorder({ getFrame: () => 1 });
  setPersonaActionTap((a) => rec.update(a));
  setPersonaContextProvider((persona) => (persona === 'lois' ? { density: 55, population: 80 } : undefined));
  notePersonaAction({ persona: 'lois', parameter: 'mirror', before: 'off', after: 'x' });
  notePersonaAction({ persona: 'lois', parameter: 'scale', before: 1, after: 2, context: { density: 9 } });
  notePersonaAction({ persona: 'davis', parameter: 'trait.wing', before: 1, after: 2 });
  setPersonaContextProvider(() => {
    throw new Error('boom');
  });
  notePersonaAction({ persona: 'lois', parameter: 'jitter', before: 1, after: 2 });
  setPersonaContextProvider(null);
  notePersonaAction({ persona: 'lois', parameter: 'bleed', before: false, after: true });
  setPersonaActionTap(null);
  assert.deepEqual(rec.finish().actions, [
    [1, 'lois', 'mirror', 'off', 'x', { density: 55, population: 80 }],
    [1, 'lois', 'scale', 1, 2, { density: 9 }],
    [1, 'davis', 'trait.wing', 1, 2],
    [1, 'lois', 'bleed', false, true],
  ]);
});

ok('recorder: an adjustment-free take has NO section (finish is undefined, the byte-identity rail)', () => {
  const rec = createPersonaActionRecorder({ getFrame: () => 0 });
  assert.equal(rec.finish(), undefined);
  rec.update({ persona: 'lois', parameter: 'density', before: 40, after: 40 }); // no change: no adjustment
  rec.update({ persona: 'lois', parameter: 'fieldForm', before: { a: 1 }, after: { a: 2 } }); // non-scalar: not a parameter value
  rec.update({ persona: 'carson', parameter: 'density', before: 1, after: 2 }); // not a director persona of this record
  assert.equal(rec.finish(), undefined, 'nothing recordable was noted, so nothing is stored');
});

ok('note: with no tap installed the note is a no-op; malformed notes never reach an installed tap', () => {
  notePersonaAction({ persona: 'lois', parameter: 'density', before: 1, after: 2 }); // must not throw
  const seen = [];
  setPersonaActionTap((a) => seen.push(a));
  notePersonaAction({ persona: 'lois', parameter: 'density', before: 1, after: 2 });
  notePersonaAction({ persona: 'lois', parameter: 'density', before: 1, after: 1 });
  notePersonaAction({ persona: 'lois', parameter: '', before: 1, after: 2 });
  notePersonaAction({ persona: 'lois', parameter: 'x', before: NaN, after: 2 });
  notePersonaAction(null);
  assert.equal(seen.length, 1, 'only the one real adjustment reached the tap');
  setPersonaActionTap(() => {
    throw new Error('a broken recorder');
  });
  notePersonaAction({ persona: 'davis', parameter: 'wing', before: 1, after: 1.1 }); // must not throw
  setPersonaActionTap(null);
});

ok('check: fail-closed on every malformation, lawful on absent', () => {
  const good = { version: 1, actions: [[3, 'lois', 'density', 1, 2]] };
  assert.equal(checkPersonaActionRecord(good), good);
  assert.equal(checkPersonaActionRecord(null), null);
  assert.equal(checkPersonaActionRecord(undefined), null);
  const bad = [
    { version: 3, actions: [] },
    { version: 1, actions: 'nope' },
    { version: 1, actions: [[3, 'lois', 'density', 1]] }, // short row
    { version: 1, actions: [[3, 'lois', 'density', 1, 2, 3]] }, // long row
    { version: 1, actions: [[3.5, 'lois', 'density', 1, 2]] }, // non-integer frame
    { version: 1, actions: [[5, 'lois', 'a', 1, 2], [4, 'lois', 'b', 1, 2]] }, // frames run backwards
    { version: 1, actions: [[3, 'queen', 'density', 1, 2]] }, // unknown persona
    { version: 1, actions: [[3, 'lois', '', 1, 2]] }, // no parameter
    { version: 1, actions: [[3, 'lois', 'density', { x: 1 }, 2]] }, // object value
    { version: 1, actions: [[3, 'lois', 'density', 'x'.repeat(65), 2]] }, // over-long string value
    { version: 1, actions: [[3, 'lois', 'density', Infinity, 2]] }, // non-finite
    { version: 1, actions: [[3, 'lois', 'density', 1, 2, { density: 3 }]] }, // v1 has no context element
    { version: 2, actions: [[3, 'lois', 'density', 1, 2, 5]] }, // context not an object
    { version: 2, actions: [[3, 'lois', 'density', 1, 2, {}]] }, // empty context (it would be absent)
    { version: 2, actions: [[3, 'lois', 'density', 1, 2, { shimmer: 0.2 }]] }, // a DAVIS key on a LOIS row (domain law)
    { version: 2, actions: [[3, 'davis', 'trait.wing', 1, 2, { density: 40 }]] }, // a LOIS key on a DAVIS row
    { version: 2, actions: [[3, 'lois', 'density', 1, 2, { density: NaN }]] }, // non-finite context value
    { version: 2, actions: [[3, 'lois', 'density', 1, 2, { density: '4' }]] }, // non-numeric context value
    { version: 2, actions: [[3, 'lois', 'density', 1, 2, { density: 4 }, 9]] }, // seven elements
  ];
  for (const b of bad) assert.equal(checkPersonaActionRecord(b), null, JSON.stringify(b).slice(0, 60));
  assert.ok(PERSONA_ACTION_MAX >= 1000, 'the cap is a sanity bound, not a ration');
});

await okAsync('take file: the section rides a real performance file through pack/unpack, intact', async () => {
  const perf = {
    format: PERFORMANCE_FORMAT,
    version: PERFORMANCE_VERSION,
    frames: 2,
    inputs: { version: INPUT_LOG_VERSION, steps: [{}, {}] },
    checkpoints: [{ frame: 0, hash: 'x' }],
    kernelVersion: 'selfcheck',
    actions: {
      version: 2,
      actions: [
        [0, 'lois', 'density', 40, 65, { density: 40, population: 120 }],
        [1, 'davis', 'trait.wing', 1, 1.1],
      ],
    },
  };
  const back = await unpackPerformance(await packPerformance(perf));
  assert.deepEqual(back.actions, perf.actions, 'the section survives the file round-trip');
  assert.equal(checkPersonaActionRecord(back.actions), back.actions, 'and validates out of the file');
  const bare = { ...perf };
  delete bare.actions;
  const back2 = await unpackPerformance(await packPerformance(bare));
  assert.ok(!('actions' in back2), 'a take with no section stays sectionless');
});

// ── driven: LOIS's acts inside real deal commits ────────────────────────────────────────────────────
const S = () => useStore.getState();
const BASE = S();
const standingForm = fieldFormForDeal({ poetId: 'teijo', pieceId: 't3' }, mkRng(3));
function resetStore(extra = {}) {
  resetDirector();
  useStore.setState({
    seed: 0x1918,
    layoutParams: { ...BASE.layoutParams, composition: 'raster', fieldForm: standingForm },
    lockedParams: {},
    poemDeal: 0,
    curatePress: 0,
    historyUndoStack: [],
    historyRedoStack: [],
    kineticChapterId: null,
    kineticLanding: null,
    kineticRound: null,
    kineticNotch: null,
    // #2771: the chapter-visit ledger is reset too. It used to ride along uncleared (see the
    // byte-identity leg's note): the first two drives stayed exact by catalogue coincidence —
    // the visit weights (1/visits) never changed a landing's outcome across one drive. NEO
    // BRUTALISM growing the deck ended the coincidence (drive two's walk weighed the chapters
    // drive one had visited, and the deals diverged with no tap anywhere near them — proven
    // with the tap disabled in both legs). Clearing the ledger restores the leg's premise:
    // the only difference left between the two drives is the tap itself.
    kineticChapterVisits: {},
    ...extra,
  });
}
// One fixed press sequence, reused by the driven leg and the byte-identity leg: voice passes run
// LOIS's round (the cut), poem re-deals and CURATE presses run landings through her review ladder.
// The deal dice are LIVE dice (layoutSlice's `die` is Math.random — replay comes from the stored
// results, not the stream), so both legs pin the die to the same seeded stream: the only difference
// left between the two runs is the tap itself.
function pinDice(seed = 0x2362) {
  let s = seed >>> 0;
  const orig = Math.random;
  Math.random = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
  return () => {
    Math.random = orig;
  };
}
function driveDeals() {
  for (let i = 0; i < 16; i++) {
    S().kineticVoicePass();
    S().redealPoem();
    S().curateUnlocked();
    S().kineticLookPass();
  }
}
const dealSnapshot = () =>
  structuredClone({
    layoutParams: S().layoutParams,
    fieldReview: S().fieldReview ?? null,
    poemDeal: S().poemDeal,
    kineticRound: S().kineticRound ?? null,
  });

// The byte-identity A/B runs FIRST among the store legs, on the process's first two drives: the deal
// machinery accumulates session state (the keeps bank) a reset does not clear, so a third identical
// drive diverges even with no tap ever installed — verified against the bare store while building
// this slice. The first two drives are exact — since #2771 the reset above also clears the chapter-
// visit ledger, the one accumulator that did reach the deals — so any difference between them could
// only come from the tap.
ok('byte-identity: the same deals with the tap off land exactly as with it on (records only)', () => {
  resetStore();
  let unpin = pinDice();
  driveDeals();
  unpin();
  const off = dealSnapshot();
  let frame = 0;
  const rec = createPersonaActionRecorder({ getFrame: () => frame++ });
  setPersonaActionTap((a) => rec.update(a));
  resetStore();
  unpin = pinDice();
  driveDeals();
  unpin();
  setPersonaActionTap(null);
  const on = dealSnapshot();
  assert.deepEqual(on, off, 'the record changed nothing the deals did');
  assert.ok(rec.finish(), 'and the tap-on run still recorded the acts');
});

let drivenRows = null;
ok('driven deals: LOIS adjustments land in the record, attributed, with before → after', () => {
  let frame = 0;
  const rec = createPersonaActionRecorder({ getFrame: () => frame++ });
  setPersonaActionTap((a) => rec.update(a));
  resetStore();
  const unpin = pinDice();
  driveDeals();
  unpin();
  setPersonaActionTap(null);
  const section = rec.finish();
  assert.ok(section, 'the driven deals produced an action record');
  drivenRows = section.actions;
  const lois = drivenRows.filter((r) => r[1] === 'lois');
  assert.ok(lois.length >= 1, `at least one LOIS adjustment was recorded (saw ${drivenRows.length} rows)`);
  for (const [f, persona, parameter, before, after] of drivenRows) {
    assert.ok(Number.isInteger(f) && f >= 0, 'frame stamped');
    assert.ok(persona === 'lois' || persona === 'davis', 'persona attributed');
    assert.ok(typeof parameter === 'string' && parameter.length > 0, 'parameter named');
    assert.notEqual(before, after, 'an adjustment changes its value');
  }
  assert.equal(checkPersonaActionRecord(section), section, 'the driven record validates whole');
});

// ── driven: DAVIS's birth shifts through the live formation path ────────────────────────────────────
ok('driven births: DAVIS trait shifts are recorded off their defaults', () => {
  resetFormation();
  const rec = createPersonaActionRecorder({ getFrame: () => 7 });
  setPersonaActionTap((a) => rec.update(a));
  const f = fertilityField(5, null, 1000, 700);
  let spot = null;
  for (let x = 25; x < 1000 && !spot; x += 25)
    for (let y = 25; y < 700 && !spot; y += 25) if (f.at(x, y) > 0.7) spot = { x, y };
  assert.ok(spot, 'a fertile spot exists');
  const crowd = [{ items: Array.from({ length: 30 }, (_, i) => ({ x: spot.x + (i % 4), y: spot.y + (i % 3) })) }];
  const inp = { dishPins: [spot], canvasW: 1000, canvasH: 700, seed: 5, seedOffsets: null };
  for (let i = 0; i < FORM_HOLD_FRAMES; i++) observeFormation(inp, crowd, () => BAND_NORMAL);
  setPersonaActionTap(null);
  assert.ok(getPinTraits()[0], 'a moth was born');
  const section = rec.finish();
  assert.ok(section, 'the birth produced an action record');
  const traits = section.actions.filter((r) => r[1] === 'davis' && r[2].startsWith('trait.'));
  assert.ok(traits.length >= 1, `at least one trait shift recorded (saw ${section.actions.length} rows)`);
  for (const [, , parameter, before, after] of traits) {
    const key = parameter.slice('trait.'.length);
    assert.equal(before, TRAIT_DEFAULTS[key], `${parameter}: before is the trait default`);
    assert.notEqual(after, before, `${parameter}: the shift moved it`);
  }
  assert.equal(checkPersonaActionRecord(section), section);
  resetFormation();
});

// ── wiring: the note sites and the take section exist where the survey found the acts ───────────────
ok('wired: every executing site notes, the take registers the section, the module stays pure', () => {
  const flat = (s) => s.replace(/\s+/g, ' ');
  const layout = flat(read('../state/slices/layoutSlice.js'));
  assert.match(layout, /noteLadderActions\(form, acted\)/, 'landPoem notes the ladder');
  assert.match(layout, /noteLadderActions\(fieldDeal, acted\)/, 'the CURATE press notes the ladder');
  assert.match(layout, /notePersonaAction\(\{ persona: 'lois', parameter: k,/, "the cut notes LOIS's re-deal");
  const spawn = flat(read('../curator/spawnState.js'));
  assert.match(spawn, /notePersonaAction\(\{ persona: 'davis', parameter: `trait\.\$\{k\}`/, 'births note the shifts');
  const trio = flat(read('../curator/trioLive.js'));
  assert.match(trio, /noteRouteAction\(res\.delta\)/, 'landed route ops are noted');
  assert.match(trio, /notePersonaAction\(\{ persona: 'davis', parameter: param,/, 'landed mark moves are noted');
  const btn = flat(read('../components/PerformanceButton.jsx'));
  assert.match(btn, /actions: actionsSection/, 'the take registers the actions section');
  assert.match(btn, /setPersonaContextProvider\(\(persona\)/, 'the take installs the LOIS context provider');
  assert.match(btn, /setPersonaContextProvider\(null\)/, 'and clears it at stop');
  const src = read('./personaActionRecord.mjs').replace(/\/\/.*$/gm, '');
  assert.ok(!/useStore|state\/|liveResolve|playback/.test(src), 'the record module touches no store, resolver or playback');
});

console.log(`personaActionRecord.selfcheck: ${n} checks passed`);
