// agentUi/uiRegistry.selfcheck.mjs — issue 2509.
// Pins the agent UI registry so the shipped manifest cannot silently drift:
//   · the registry is well-formed (UI_PROBLEMS) and covers the ruled panel list;
//   · the manifest is exactly the registry's JSON form (round-trip + per-control equality);
//   · every channel names something real — a bus event in Events, a store action on the
//     live store, a dispatch type in state/actions.js, a module export that exists in
//     its file AND in the bridge's channel table, a recipe the bridge implements;
//   · every read path resolves against the live store's state keys (layoutParams keys
//     against DEFAULT_LAYOUT_PARAMS, beastSettings keys against the initial state,
//     light keys against LIGHT_DEFAULT);
//   · every lpRow's stops match PARAM_STOPS and its range matches PARAM_SPEC (with the
//     documented editor-span / exiled-key exceptions pinned below), and the two option
//     lists QA caught as copies (KINEME_PATTERNS, DOCTRINE_IDS) equal their module exports;
//   · the bridge's state() allowlist is exactly the registered read surface, and known
//     unregistered store keys are refused by name;
//   · every entry's source component exists and names the channel's own literal
//     (Events.<NAME> / the store action / the dispatch type / the module export) —
//     the registry describes the UI as built, not as imagined.
// Run: node src/agentUi/uiRegistry.selfcheck.mjs

import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AGENT_UI_SCHEMA, PANELS, UI_CONTROLS, UI_PROBLEMS, buildManifest, controlById } from './uiRegistry.mjs';
import { MODULE_CHANNELS, MODULE_READS, RECIPES, STATE_READ_PATHS, act, read, stateSnapshot } from './uiBridge.mjs';
import { MAX_MAGNETS } from '../engine/dishFluid.mjs';
import { Events } from '../composition/eventBus.js';
import { wireEventBus } from '../composition/wireEventBus.js';
import { applyAction } from '../state/applyAction.js';
import { createLiveResolver, getLastCasts, getLastCastMarks } from '../gl/liveResolve.mjs';
import { setCastBase } from '../curator/castTasteLive.js';
import { castListRows } from '../panels/layout/castList.mjs';
import * as Actions from '../state/actions.js';
import { useStore } from '../state/store.js';
import { DEFAULT_LAYOUT_PARAMS, PARAM_SPEC, PARAM_STOPS } from '../data/layout-modes.js';
import { BEAST_SETTING_RANGES } from '../engine/beastSettings.mjs';
import { KINEME_PATTERNS } from '../engine/kineme.js';
import { DOCTRINE_IDS } from '../curator/doctrines.mjs';
import { LIGHT_DEFAULT } from '../data/light.js';
import {
  LEVEL_MAX,
  MOVE_BEATS,
  MOVES_MAX,
  choreoCalm,
  choreoInput,
  choreoLevels,
  choreoMoves,
  resetChoreo,
} from '../engine/choreo/score.mjs';

const SRC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
const check = (ok, msg) => {
  if (!ok) failures.push(msg);
};

// ── shape + coverage ──────────────────────────────────────────────────────────
check(UI_PROBLEMS.length === 0, `UI_PROBLEMS not empty: ${UI_PROBLEMS.join(' | ')}`);
const REQUIRED_PANELS = [
  'topbar',
  'canvas',
  'assets',
  'inspector',
  'shelf',
  'build',
  'play',
  'pipeline',
  'stimuli',
  'directors',
  'dev',
  'wetlab',
  'studio',
  'transport',
];
check(
  JSON.stringify(PANELS.map((p) => p.id)) === JSON.stringify(REQUIRED_PANELS),
  `panel list drifted: ${PANELS.map((p) => p.id).join(',')}`,
);

// ── manifest correspondence ───────────────────────────────────────────────────
const manifest = buildManifest();
check(manifest.schema === AGENT_UI_SCHEMA, 'manifest schema mismatch');
const roundTripped = JSON.parse(JSON.stringify(manifest));
check(JSON.stringify(roundTripped) === JSON.stringify(manifest), 'manifest is not pure JSON data');
check(manifest.controls.length === UI_CONTROLS.length, 'manifest control count != registry count');
for (const mc of manifest.controls) {
  const rc = controlById(mc.id);
  check(!!rc, `manifest control ${mc.id} missing from registry`);
  if (rc) check(JSON.stringify(mc) === JSON.stringify({ ...rc }), `manifest control ${mc.id} != registry entry`);
}
const byPanelSum = Object.values(manifest.counts.byPanel).reduce((a, b) => a + b, 0);
check(byPanelSum === UI_CONTROLS.length, 'byPanel counts do not sum to the control count');

// ── channels name real things ─────────────────────────────────────────────────
const state = useStore.getState();
const usedModuleKeys = new Set();
const usedRecipes = new Set();
for (const c of UI_CONTROLS) {
  const ch = c.channel;
  if (!ch) continue;
  if (ch.kind === 'bus') {
    for (const e of ch.emits ?? [ch]) {
      check(Object.hasOwn(Events, e.event), `${c.id}: bus event ${e.event} not in Events`);
    }
  } else if (ch.kind === 'store') {
    check(typeof state[ch.action] === 'function', `${c.id}: store action ${ch.action} not a function on the store`);
  } else if (ch.kind === 'apply') {
    check(Actions[ch.type] === ch.type, `${c.id}: dispatch type ${ch.type} not exported from state/actions.js`);
  } else if (ch.kind === 'module') {
    const key = `${ch.module}#${ch.export}`;
    usedModuleKeys.add(key);
    check(typeof MODULE_CHANNELS[key] === 'function', `${c.id}: bridge has no module channel ${key}`);
    const file = path.join(SRC, ch.module);
    check(existsSync(file), `${c.id}: module file missing: ${ch.module}`);
    if (existsSync(file)) {
      const text = readFileSync(file, 'utf8');
      const re = new RegExp(`export\\s+(async\\s+)?(function|const|let|var)\\s+${ch.export}\\b`);
      check(re.test(text), `${c.id}: ${ch.export} not exported from ${ch.module}`);
    }
  } else if (ch.kind === 'recipe') {
    usedRecipes.add(ch.recipe);
    check(typeof RECIPES[ch.recipe] === 'function', `${c.id}: bridge has no recipe ${ch.recipe}`);
  }
}
for (const key of Object.keys(MODULE_CHANNELS))
  check(usedModuleKeys.has(key), `bridge module channel ${key} unused by the registry`);
for (const name of Object.keys(RECIPES)) check(usedRecipes.has(name), `bridge recipe ${name} unused by the registry`);

// ── reads resolve ─────────────────────────────────────────────────────────────
// A layout param key is real when any of the layout-modes tables knows it. Three keys
// are read-time-defaulted by design (the panels read them with a ?? fallback and they
// live outside every table — accumScan's exile is documented at layout-modes.js:124);
// each exempt key is pinned against the component that reads it that way.
const READ_DEFAULTED_KEYS = {
  phylloForm: 'panels/layout/LayoutSliders.jsx', // #2931: absent = SEED
  totemSense: 'panels/layout/TotemButton.jsx', // #3022: absent = 'shape'
  fillShape: 'panels/layout/LayoutSliders.jsx', // #2980: absent = the newest upload
  riftShear: 'panels/layout/LayerRows.jsx', // #2607 — moved beside the layer stack
  dishMath: 'panels/layout/LayerRows.jsx', // #2474 — the MATH dial, read with the same ?? fallback
  accumScan: 'panels/layout/AccumFamily.jsx',
  accumScanFlip: 'panels/layout/AccumFamily.jsx',
};
const isLayoutParamKey = (key) =>
  Object.hasOwn(DEFAULT_LAYOUT_PARAMS, key) ||
  Object.hasOwn(PARAM_SPEC, key) ||
  Object.hasOwn(PARAM_STOPS, key) ||
  Object.hasOwn(READ_DEFAULTED_KEYS, key);
for (const [key, file] of Object.entries(READ_DEFAULTED_KEYS)) {
  const text = readFileSync(path.join(SRC, file), 'utf8');
  check(text.includes(`'${key}'`) || text.includes(`.${key}`), `read-defaulted key ${key} not read in ${file}`);
}
for (const c of UI_CONTROLS) {
  for (const r of c.reads ?? []) {
    if (r.startsWith('module:')) {
      check(typeof MODULE_READS[r.slice('module:'.length)] === 'function', `${c.id}: no bridge module read for ${r}`);
      continue;
    }
    const [head, sub] = r.split('.');
    check(Object.hasOwn(state, head), `${c.id}: read head ${head} not a state key`);
    if (head === 'layoutParams' && sub) {
      check(isLayoutParamKey(sub), `${c.id}: layoutParams.${sub} unknown to the layout-modes tables`);
    }
    if (head === 'light' && sub) {
      check(Object.hasOwn(LIGHT_DEFAULT, sub), `${c.id}: light.${sub} not a key of LIGHT_DEFAULT (data/light.js)`);
    }
    if (head === 'beastSettings' && sub) {
      check(Object.hasOwn(state.beastSettings ?? {}, sub), `${c.id}: beastSettings.${sub} not in the initial state`);
      if (Object.hasOwn(BEAST_SETTING_RANGES, sub)) {
        const range = BEAST_SETTING_RANGES[sub];
        if (c.range) {
          check(
            c.range.min === range.min && c.range.max === range.max,
            `${c.id}: range ${c.range.min}..${c.range.max} != BEAST_SETTING_RANGES ${range.min}..${range.max}`,
          );
        }
      }
    }
  }
  // LAYOUT_PARAM literal keys must be real layout params too.
  const ch = c.channel;
  if (ch?.kind === 'bus') {
    for (const e of ch.emits ?? [ch]) {
      if (
        e.event === 'LAYOUT_PARAM' &&
        e.payload &&
        typeof e.payload.key === 'string' &&
        !e.payload.key.includes('$')
      ) {
        check(
          isLayoutParamKey(e.payload.key),
          `${c.id}: LAYOUT_PARAM key ${e.payload.key} unknown to the layout-modes tables`,
        );
      }
    }
  }
}

// ── lpRow stops / ranges vs the app's own tables ─────────────────────────────
// Every entry carrying `stops` is a BUILD layout-param row (lpRow). Its stops must
// equal PARAM_STOPS and its range must match PARAM_SPEC, with three documented
// exception classes, each pinned exactly rather than waived:
//   · LP_STOPS_NO_TABLE — riftShear is exiled from the stop table by design (it adds
//     no default layout key); dishMath (#2474) is exiled the same way, for the same
//     reason. Their stops are literals in their panel rows, pinned here against
//     those literals, which must also appear in the source component.
//   · LP_RANGE_EDITOR_SPANS — PARAM_SPEC is the project-load trust boundary; the
//     registry range is the panel editor's span, which is narrower for two rows:
//     swarmCohesion's editor max is 0.6 (#272 retune, per the PARAM_STOPS comment)
//     and leaveFade's editor spans its usable 0..0.2. The span is pinned exactly
//     AND must live inside the spec bounds.
//   · LP_RANGE_NO_SPEC — the keys with no PARAM_SPEC entry at all (accumScan's
//     exile is documented at layout-modes.js; riftShear and dishMath likewise):
//     panel span pinned.
const LP_STOPS_NO_TABLE = { riftShear: '[0, 0.25, 0.55, 1]', dishMath: '[0, 0.25, 0.55, 1]' };
const LP_RANGE_EDITOR_SPANS = {
  swarmCohesion: { min: 0, max: 0.6 },
  leaveFade: { min: 0, max: 0.2 },
};
const LP_RANGE_NO_SPEC = {
  riftShear: { min: 0, max: 1 },
  dishMath: { min: 0, max: 1 },
  accumScan: { min: 0, max: 1 },
};
for (const c of UI_CONTROLS) {
  if (!c.stops) continue;
  const ch = c.channel;
  const emit0 = ch?.kind === 'bus' ? (ch.emits ?? [ch])[0] : null;
  const key =
    emit0?.event === 'LAYOUT_PARAM' && typeof emit0.payload?.key === 'string' && !emit0.payload.key.includes('$')
      ? emit0.payload.key
      : null;
  check(key !== null, `${c.id}: carries stops but is not a literal LAYOUT_PARAM row — the stops pin cannot see it`);
  if (!key) continue;
  if (Object.hasOwn(PARAM_STOPS, key)) {
    check(
      JSON.stringify(c.stops) === JSON.stringify(PARAM_STOPS[key].stops),
      `${c.id}: stops ${JSON.stringify(c.stops)} != PARAM_STOPS.${key} ${JSON.stringify(PARAM_STOPS[key].stops)}`,
    );
  } else if (Object.hasOwn(LP_STOPS_NO_TABLE, key)) {
    check(
      JSON.stringify(c.stops) === JSON.stringify(JSON.parse(LP_STOPS_NO_TABLE[key])),
      `${c.id}: stops ${JSON.stringify(c.stops)} != the panel-literal stops pinned for ${key}`,
    );
    const text = readFileSync(path.join(SRC, c.source), 'utf8');
    check(
      text.includes(`stops={${LP_STOPS_NO_TABLE[key]}}`),
      `${c.id}: source ${c.source} does not carry the pinned stops literal for ${key}`,
    );
  } else {
    check(false, `${c.id}: stops for ${key} have no PARAM_STOPS entry and no pinned exception`);
  }
  check(!!c.range, `${c.id}: lpRow carries stops but no range`);
  if (c.range) {
    if (Object.hasOwn(LP_RANGE_NO_SPEC, key)) {
      const span = LP_RANGE_NO_SPEC[key];
      check(
        c.range.min === span.min && c.range.max === span.max,
        `${c.id}: range ${c.range.min}..${c.range.max} != the pinned no-spec span ${span.min}..${span.max} for ${key}`,
      );
    } else if (Object.hasOwn(PARAM_SPEC, key)) {
      const spec = PARAM_SPEC[key];
      check(
        c.range.min >= spec.min && c.range.max <= spec.max,
        `${c.id}: range ${c.range.min}..${c.range.max} escapes PARAM_SPEC.${key} ${spec.min}..${spec.max}`,
      );
      const span = LP_RANGE_EDITOR_SPANS[key] ?? spec;
      check(
        c.range.min === span.min && c.range.max === span.max,
        `${c.id}: range ${c.range.min}..${c.range.max} != ${LP_RANGE_EDITOR_SPANS[key] ? 'pinned editor span' : 'PARAM_SPEC.' + key} ${span.min}..${span.max}`,
      );
    } else {
      check(false, `${c.id}: range for ${key} has no PARAM_SPEC entry and no pinned exception`);
    }
  }
}

// ── imported option lists equal their module exports ─────────────────────────
// The registry imports these; the pin catches a future re-literalization that drifts.
check(
  JSON.stringify(controlById('directors.motion')?.options) === JSON.stringify(KINEME_PATTERNS),
  'directors.motion options != KINEME_PATTERNS (engine/kineme.js)',
);
check(
  JSON.stringify(controlById('directors.doctrine')?.options) === JSON.stringify(DOCTRINE_IDS),
  'directors.doctrine options != DOCTRINE_IDS (curator/doctrines.mjs)',
);

// ── state() allowlist: exactly the registered read surface ───────────────────
{
  const expected = new Set([
    ...UI_CONTROLS.flatMap((c) => c.reads ?? []),
    ...Object.keys(MODULE_READS).map((k) => `module:${k}`),
  ]);
  check(
    STATE_READ_PATHS.length === expected.size,
    `STATE_READ_PATHS has ${STATE_READ_PATHS.length} paths, registry read surface has ${expected.size}`,
  );
  for (const p of STATE_READ_PATHS) check(expected.has(p), `STATE_READ_PATHS names unregistered path ${p}`);
  for (const p of expected) check(STATE_READ_PATHS.includes(p), `registered read ${p} missing from STATE_READ_PATHS`);
  const snap = stateSnapshot();
  check(
    JSON.stringify(Object.keys(snap).sort()) === JSON.stringify([...STATE_READ_PATHS]),
    'state() with no keys must return exactly the registered read paths',
  );
  check(
    JSON.stringify(Object.keys(stateSnapshot(['layers']))) === JSON.stringify(['layers']),
    "state(['layers']) must return only the layers path",
  );
  // The overreach QA flagged, refused by name: whole-store keys no control reads.
  for (const bad of ['shelfDiskRoot', 'keeps', 'historyUndoStack', 'midiMap', 'layoutParams.nope', 'light.xNope']) {
    const r = stateSnapshot([bad]);
    check(r && r.ok === false, `state() must refuse unregistered key ${bad}`);
  }
}

// ── transport.ferro-magnet-place: the magnet placement act, behaviourally ───
// The bench harness (#2703) needs to place dish magnets through the bridge: the
// MAGNETS control only arms the stage gesture, and the magnet list was not a
// registered read. The place control's channel is the store's own
// placeDishFluidMagnet fed by the two '$param.x' / '$param.y' templates (the
// '$param.a.b' form the header documents) — no new bridge mechanism. These
// checks drive the REAL bridge act()/read() against the REAL store.
{
  const entry = controlById('transport.ferro-magnet-place');
  check(!!entry, 'transport.ferro-magnet-place missing from the registry');
  if (entry) {
    check(
      entry.channel?.kind === 'store' && entry.channel?.action === 'placeDishFluidMagnet',
      'ferro-magnet-place: channel is not the store placeDishFluidMagnet action',
    );
    check(
      JSON.stringify(entry.channel?.args) === JSON.stringify(['$param.x', '$param.y']),
      `ferro-magnet-place: args ${JSON.stringify(entry.channel?.args)} != ['$param.x', '$param.y']`,
    );
    check(
      (entry.reads ?? []).includes('dishFluidMagnets'),
      'ferro-magnet-place: dishFluidMagnets is not a registered read on the control',
    );
  }
  check(STATE_READ_PATHS.includes('dishFluidMagnets'), 'dishFluidMagnets missing from the state() allowlist');

  const st = useStore.getState();
  st.setDishFluidMagnets([]);
  const placed = act('transport.ferro-magnet-place', undefined, { x: 0.25, y: 0.75 });
  check(placed.ok === true, `ferro-magnet-place act failed: ${placed.error ?? '?'}`);
  check(
    JSON.stringify(useStore.getState().dishFluidMagnets) === JSON.stringify([{ x: 0.25, y: 0.75 }]),
    `ferro-magnet-place: store holds ${JSON.stringify(useStore.getState().dishFluidMagnets)}, expected [{x:0.25,y:0.75}]`,
  );
  check(
    JSON.stringify(placed.after?.dishFluidMagnets) === JSON.stringify([{ x: 0.25, y: 0.75 }]),
    'ferro-magnet-place: act() readback does not show the placed magnet',
  );
  // Sanitization rides the store action: out-of-dish coordinates clamp, a
  // non-finite point is dropped — the control adds no sanitizer of its own.
  act('transport.ferro-magnet-place', undefined, { x: 1.4, y: -0.2 });
  check(
    JSON.stringify(useStore.getState().dishFluidMagnets[1]) === JSON.stringify({ x: 1, y: 0 }),
    `ferro-magnet-place: clamped magnet is ${JSON.stringify(useStore.getState().dishFluidMagnets[1])}, expected {x:1,y:0}`,
  );
  act('transport.ferro-magnet-place', undefined, { x: NaN, y: 0.5 });
  check(
    useStore.getState().dishFluidMagnets.length === 2,
    'ferro-magnet-place: a non-finite point was not dropped by the store sanitizer',
  );
  // The registered read path returns the live list, through read() and state().
  const viaRead = read('transport.ferro-magnet-place');
  check(
    viaRead.ok === true &&
      JSON.stringify(viaRead.values?.dishFluidMagnets) === JSON.stringify(useStore.getState().dishFluidMagnets),
    'ferro-magnet-place: read() does not return the live magnet list',
  );
  check(
    JSON.stringify(stateSnapshot(['dishFluidMagnets'])?.dishFluidMagnets) ===
      JSON.stringify(useStore.getState().dishFluidMagnets),
    "state(['dishFluidMagnets']) does not return the live magnet list",
  );
  // The MAX_MAGNETS cap holds through the control, as it does for a stage tap.
  st.setDishFluidMagnets([]);
  for (let i = 0; i < MAX_MAGNETS + 2; i += 1) {
    act('transport.ferro-magnet-place', undefined, { x: 0.1 + i * 0.05, y: 0.5 });
  }
  check(
    useStore.getState().dishFluidMagnets.length === MAX_MAGNETS,
    `ferro-magnet-place: cap breached — ${useStore.getState().dishFluidMagnets.length} magnets > MAX_MAGNETS ${MAX_MAGNETS}`,
  );
  st.setDishFluidMagnets([]);
}

// ── build.cast: the CAST gate and the standing-cast read, behaviourally ────
// The capture rig (#2781) needs to turn CAST on through the bridge and verify
// a deal landed — the owed #2606 captures failed exactly there (counts at 0
// because no cast was dealt). The gate's channel is the chip's own emit
// (CAST_TOGGLE → wireEventBus → dispatch → setCastOn); the counts' home is
// curator/castTasteLive.js, which the loop feeds every frame via setCastBase
// and the panel reads through the same two getters registered here. These
// checks wire the bus exactly as the app boots it, drive the REAL bridge
// act()/read()/state() against the REAL store, and deal through the REAL
// resolver under the loop's discipline (the castDeal pattern: the off→on
// transition counts one deal on the input, the resolve publishes, the loop
// hands the standing casts to castTasteLive).
{
  const CAST_BASE_KEY = 'module:curator/castTasteLive.js#getCastBase';
  const CAST_MARKS_KEY = 'module:curator/castTasteLive.js#getCastMarks';
  const toggle = controlById('build.cast');
  check(!!toggle, 'build.cast missing from the registry');
  if (toggle) {
    check(
      toggle.channel?.kind === 'bus' &&
        toggle.channel?.event === 'CAST_TOGGLE' &&
        toggle.channel?.payload === '$toggle',
      'build.cast: channel is not the CAST_TOGGLE bus emit with a $toggle payload',
    );
    check((toggle.reads ?? []).includes('castOn'), 'build.cast: castOn is not a registered read on the control');
  }
  const list = controlById('build.cast-list');
  check(!!list, 'build.cast-list missing from the registry');
  if (list) {
    check(!list.channel, 'build.cast-list: a readout carries no channel');
    for (const p of [CAST_BASE_KEY, CAST_MARKS_KEY])
      check((list.reads ?? []).includes(p), `build.cast-list: ${p} is not a registered read on the readout`);
  }
  for (const p of ['castOn', CAST_BASE_KEY, CAST_MARKS_KEY])
    check(STATE_READ_PATHS.includes(p), `${p} missing from the state() allowlist`);

  wireEventBus(applyAction); // the app's own boot wiring: the chip's emit reaches the slice
  const freshStore = () => useStore.setState(useStore.getInitialState(), true);
  const undoDepth = () => useStore.getState().historyUndoStack.length;
  freshStore();
  setCastBase(null, null);

  // Off is the undealt state — and asking for off while off changes nothing:
  // no flip, no undo step, no cast standing on the read.
  const offAct = act('build.cast', false);
  check(offAct.ok === true && offAct.noop === true, 'build.cast: act(off) while off is not a no-op success');
  check(useStore.getState().castOn === false && undoDepth() === 0, 'build.cast: act(off) while off moved the store');
  const offRead = read('build.cast-list');
  check(
    offRead.ok === true && offRead.values?.[CAST_BASE_KEY] == null,
    'build.cast-list: a cast stands while CAST is off',
  );

  // off→on flips castOn through the real chain (emit → dispatch → setCastOn),
  // exactly one undo step — the slice action's own.
  const onAct = act('build.cast', true);
  check(onAct.ok === true, `build.cast act(on) failed: ${onAct.error ?? '?'}`);
  check(useStore.getState().castOn === true, 'build.cast: castOn did not flip on');
  check(onAct.after?.castOn === true, 'build.cast: act() readback does not show castOn on');
  check(undoDepth() === 1, `build.cast: the flip pushed ${undoDepth()} undo steps, expected exactly 1`);

  // The deal: one frame through the real resolver under the loop's discipline
  // (the castDeal fixture: the seed never moves, only the toggle deals), then
  // the loop's own hand-off — after which the registered read reports the
  // dealt cast with the nonzero counts the Cast list shows.
  const HEROES = [
    { id: 'user:cn-00000001', category: 'construct', weight: 'medium', svg: '<g><circle cx="50" cy="50" r="30"/></g>' },
    {
      id: 'user:cn-00000003',
      category: 'construct',
      weight: 'medium',
      svg: '<g><rect x="20" y="20" width="60" height="60"/></g>',
    },
  ];
  const resolver = createLiveResolver();
  resolver.resolveLayers({
    canvasW: 1000,
    canvasH: 700,
    layers: [{ id: 'lyr-a', name: 'a', visible: true, layerBlendMode: 'normal', layerOpacity: 1 }],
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
    loopTimeMs: 11 * (1000 / 60),
    dtSec: 1 / 60,
    layoutParams: {
      ...DEFAULT_LAYOUT_PARAMS,
      mode: 'grid',
      count: 60,
      scale: [0.4, 0.8],
      kinemeBreath: 0,
      kinemePulse: 0,
      kinemeDrift: 0,
    },
    castOn: true,
    castDeal: 1, // the one deal the off→on flip counted, riding the input as the loop rides it
  });
  setCastBase(getLastCasts(), getLastCastMarks()); // liveLoop's hand-off, verbatim
  resolver.dispose();
  const dealt = read('build.cast-list');
  check(dealt.ok === true, `build.cast-list read failed: ${dealt.error ?? '?'}`);
  const casts = dealt.values?.[CAST_BASE_KEY];
  const marks = dealt.values?.[CAST_MARKS_KEY];
  check(!!casts && typeof casts === 'object', 'build.cast-list: no standing cast after the deal');
  const layerIds = casts ? Object.keys(casts) : [];
  check(layerIds.length > 0, 'build.cast-list: the standing cast names no layer');
  const entry = layerIds.length ? casts[layerIds[0]] : null;
  const rows = castListRows({
    cast: entry?.cast ?? null,
    marks: entry ? (marks?.[layerIds[0]] ?? 0) : 0,
    hand: useStore.getState().castHand,
  });
  const heroes = rows.find((r) => r.row === 'heroes');
  check(
    !!entry?.cast && !!heroes && heroes.count > 0,
    `build.cast-list: the dealt cast counts ${heroes?.count ?? 0} heroes, expected nonzero`,
  );
  check(
    JSON.stringify(stateSnapshot([CAST_BASE_KEY])?.[CAST_BASE_KEY]) === JSON.stringify(casts ?? null),
    `state(['${CAST_BASE_KEY}']) does not return the standing cast`,
  );

  // on→off (a bare toggle act): the gate flips back, and the loop's off
  // hand-off — null, as liveLoop hands it — returns the read to the undealt
  // state: no cast standing, every row counting 0, as the panel shows it.
  const off2 = act('build.cast');
  check(off2.ok === true && useStore.getState().castOn === false, 'build.cast: the toggle did not flip back off');
  setCastBase(null, null);
  const backRead = read('build.cast-list');
  check(
    backRead.values?.[CAST_BASE_KEY] == null,
    'build.cast-list: the cast still stands after CAST off and the off hand-off',
  );
  check(
    castListRows({ cast: null, marks: 0, hand: useStore.getState().castHand }).every((r) => r.count === 0),
    'build.cast-list: the undealt rows do not all count 0',
  );

  freshStore();
  setCastBase(null, null);
}

// ── build.choreo-{level,move,calm}: CHOREO one-API calls in the manifest (#3062) ─
// All three CHOREO verbs go through the same choreo/score.mjs module channels as
// window.__KC_UI__.choreo, with registered module readbacks in state()/read().
{
  const LEVEL_KEY = 'module:engine/choreo/score.mjs#choreoLevels';
  const MOVES_KEY = 'module:engine/choreo/score.mjs#choreoMoves';
  const CALM_KEY = 'module:engine/choreo/score.mjs#choreoCalm';

  const levelCtl = controlById('build.choreo-level');
  const moveCtl = controlById('build.choreo-move');
  const calmCtl = controlById('build.choreo-calm');
  check(!!levelCtl, 'build.choreo-level missing from the registry');
  check(!!moveCtl, 'build.choreo-move missing from the registry');
  check(!!calmCtl, 'build.choreo-calm missing from the registry');
  for (const p of [LEVEL_KEY, MOVES_KEY, CALM_KEY]) {
    check(STATE_READ_PATHS.includes(p), `${p} missing from the state() allowlist`);
  }

  resetChoreo();
  // 1. level
  const lvlOk = act('build.choreo-level', 1.4, 'breeze');
  check(lvlOk.ok === true, `build.choreo-level act failed: ${lvlOk.error ?? '?'}`);
  check(choreoLevels().breeze === 1.4, `build.choreo-level: breeze is ${choreoLevels().breeze}, expected 1.4`);
  check(lvlOk.after?.[LEVEL_KEY]?.breeze === 1.4, 'build.choreo-level: act() readback did not reflect 1.4');
  const lvlClamp = act('build.choreo-level', 99, 'all');
  check(lvlClamp.ok === true && choreoLevels().all === LEVEL_MAX, 'build.choreo-level: did not clamp to LEVEL_MAX');
  const lvlBad = act('build.choreo-level', 1, 'hand');
  check(lvlBad.ok === false, 'build.choreo-level: invalid layer hand must return ok:false');
  const lvlRead = read('build.choreo-level');
  check(lvlRead.ok === true && lvlRead.values?.[LEVEL_KEY]?.breeze === 1.4, 'build.choreo-level: read() mismatch');

  // 2. move
  const mvOk = act('build.choreo-move', 'lean', { beats: 8, strength: 1, dir: 180 });
  check(mvOk.ok === true, `build.choreo-move act failed: ${mvOk.error ?? '?'}`);
  check(JSON.stringify(choreoMoves()) === JSON.stringify(['lean']), 'build.choreo-move: move not queued');
  check(
    JSON.stringify(mvOk.after?.[MOVES_KEY]) === JSON.stringify(['lean']),
    'build.choreo-move: act() readback mismatch',
  );
  const mvBad = act('build.choreo-move', 'not-a-move');
  check(mvBad.ok === false, 'build.choreo-move: unknown move must return ok:false');
  for (let i = 1; i < MOVES_MAX; i += 1) {
    check(act('build.choreo-move', 'swell').ok === true, `build.choreo-move: slot ${i} refused early`);
  }
  const mvCap = act('build.choreo-move', 'open');
  check(mvCap.ok === false, 'build.choreo-move: exceeding MOVES_MAX must return ok:false');

  // 3. calm (pending before next frame AND remaining beats while active after choreoInput)
  const calmOk = act('build.choreo-calm', 16);
  check(calmOk.ok === true, `build.choreo-calm act failed: ${calmOk.error ?? '?'}`);
  check(choreoCalm() === 16, `build.choreo-calm: pending beats is ${choreoCalm()}, expected 16`);
  check(calmOk.after?.[CALM_KEY] === 16, 'build.choreo-calm: act() readback mismatch');
  choreoInput(10);
  choreoInput(14);
  check(
    read('build.choreo-calm').values?.[CALM_KEY] === 12,
    `build.choreo-calm: active remaining beats after 4 beats elapsed is ${read('build.choreo-calm').values?.[CALM_KEY]}, expected 12`,
  );
  choreoInput(27);
  check(read('build.choreo-calm').values?.[CALM_KEY] === 0, 'build.choreo-calm: expired calm must read back as 0');
  const calmClamp = act('build.choreo-calm', 999);
  check(calmClamp.ok === true && choreoCalm() === MOVE_BEATS[1], 'build.choreo-calm: did not clamp to MOVE_BEATS[1]');
  const calmBad = act('build.choreo-calm', 'quiet');
  check(calmBad.ok === false, 'build.choreo-calm: non-number must return ok:false');
  const calmRead = read('build.choreo-calm');
  check(calmRead.ok === true && calmRead.values?.[CALM_KEY] === MOVE_BEATS[1], 'build.choreo-calm: read() mismatch');

  resetChoreo();
  choreoInput(0);
}

// ── source pins: the component exists and names the channel literal ──────────
// A few controls build their emit key dynamically (template keys, `${name}Fade`);
// their pin literal is the stable fragment the source actually contains.
const PIN_OVERRIDES = {
  'build.tunnel-fade': 'tunnel',
  'build.prism-fade': 'prism',
  'build.flow-fade': 'flow',
  'directors.behave-override': 'behave',
};
function pinLiteral(c) {
  if (PIN_OVERRIDES[c.id]) return PIN_OVERRIDES[c.id];
  const ch = c.channel;
  if (!ch) return null;
  if (ch.kind === 'bus') {
    const first = (ch.emits ?? [ch])[0];
    return `Events.${first.event}`;
  }
  if (ch.kind === 'store') return ch.action;
  if (ch.kind === 'apply') return ch.type;
  if (ch.kind === 'module') return ch.export;
  return null; // recipes: bridge-side, pinned above
}
for (const c of UI_CONTROLS) {
  if (!c.source) {
    failures.push(`${c.id}: no source component named`);
    continue;
  }
  const file = path.join(SRC, c.source);
  check(existsSync(file), `${c.id}: source missing: ${c.source}`);
  if (!existsSync(file)) continue;
  const literal = pinLiteral(c);
  if (literal) {
    const text = readFileSync(file, 'utf8');
    check(text.includes(literal), `${c.id}: source ${c.source} does not name ${literal}`);
  }
}

if (failures.length > 0) {
  console.error(`uiRegistry.selfcheck: ${failures.length} FAILURE(S)`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
console.log(
  `uiRegistry.selfcheck: OK — ${UI_CONTROLS.length} controls, ${PANELS.length} panels, manifest correspondence + channels + reads + sources pinned`,
);
