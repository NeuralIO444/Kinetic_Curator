import { DEFAULT_LAYOUT_PARAMS, BLEND_MODES } from '../../data/layout-modes.js';
import { initialEnabledAssets } from './globalSlice.js';
import {
  defaultFxEffects,
  defaultFxParams,
  isFxLayer,
  FX_EFFECT_DEFS,
  FX_MENU_KINDS,
  availableFxKinds,
  fxEffectInsertIndex,
} from '../../fx/fxFilters.js';
import {
  isMathLayer,
  defaultMathEffects,
  defaultMathParams,
  MATH_EFFECT_DEFS,
  MATH_MOD_SOURCES,
  MAX_MATH_OPS,
} from '../../fx/mathFilters.js';
import { MAX_LAYERS } from '../projectNormalize.js';
import { pushToUndo, UNDO_KIND_LAYERS } from '../history.js';
import { normalizeSeedOffsets } from '../../engine/kernel/rng.js';
import { swapLedger } from '../effectSwap.mjs'; // #2707: an effect the artist touched is theirs for 32 bars
import { getMusicalTime } from '../../composition/clockLive.js';
import { removePatchSample } from '../../engine/kernel/tracks/patchDiag.mjs';
import { removeSliceSample } from '../../fx/slicerDiag.mjs'; // #2778 — drop slicer drive diagnostic on removal
import { isTapeFull } from '../tapeBudget.js';
import { fxBeforeMath, canTrade, canonicalStrataOrder } from '../layerOrder.js';
import { sanitizeStratumRotation } from '../stratumRotation.js';
import { PATTERN_DEFAULT_DENSITY, PATTERN_PARAM_KEYS, defaultPattern, sanitizePattern } from '../patternTrack.js';

// #1609 (Strata Q Phase 3) — the fixed skeleton, Matt's rulings D3/D5/D6
// (2026-10-15): exactly 2 CONTENT strata (a double exposure), 1 MATH layer,
// 1 FX layer. These caps gate ADD/DUP here; the project loader trims legacy
// stacks to the same shape on load, said out loud (projectNormalize.js).
// PATTERN strata are the ground itself (D4): they spend no skeleton slot and
// are bounded only by the document's MAX_LAYERS, like everything else.
//
// #2038 (Matt's ruling, 2026-11-08) — the skeleton is rebuilt: the
// double-exposure pair is superseded by ONE content stratum ("the content
// stratum is the normal asset stage system"), patterns are pinned to the
// bottom LOCKED, and the full order is fixed — patterns → content → FX →
// MATH (layerOrder.js canonicalStrataOrder). Legacy two-content documents
// migrate at the load door: the surplus content stratum trims, named, in
// the same said-out-loud receipt as every #1609 trim.
export const MAX_CONTENT_TRACKS = 1;
export const MAX_FX_TRACKS = 1;
// #1010 — MATH is a third track type: same grammar as FX (add/remove/hide/
// solo/opacity/reorder), riding the same fold. Adjustment tracks (FX+MATH)
// stay above KC tracks, and since #1048 every FX track folds before every
// MATH track (layerOrder.js) — the tone grade is applied last.
export const MAX_MATH_TRACKS = 1;

/** Adjustment track: FX or MATH — the two families that grade everything below. */
export const isAdjustmentLayer = (layer) => isFxLayer(layer) || isMathLayer(layer);

// #1097 — PATTERN is a third track type: it sits in the content group (composites like content,
// rides the FX fold) but is NOT a KC track. Its parameters live on the layer (`layer.pattern`),
// it has no snapshot, and it is never the active layer that owns BUILD's sliders and the seed.
export const isPatternLayer = (layer) => !!layer && layer.type === 'pattern';
/** A KC track: the only layer type that owns the BUILD sliders, the seed and a snapshot. */
export const isKcLayer = (layer) => !!layer && !isAdjustmentLayer(layer) && !isPatternLayer(layer);

let layerIds = 0;
/** The counter keeps two layers of one session apart, also in the same millisecond; the random part, those of two sessions. */
function makeLayerId() {
  const chance = Math.floor(Math.random() * 1e4)
    .toString(36)
    .padStart(3, '0');
  return `layer-${Date.now().toString(36)}-${(layerIds++).toString(36)}${chance}`;
}

function freshSnapshot(seed, seedOffsets) {
  return {
    seed: seed >>> 0,
    seedOffsets: normalizeSeedOffsets(seedOffsets),
    paletteId: 'praystation',
    paletteOverrides: null,
    layoutParams: { ...DEFAULT_LAYOUT_PARAMS, transport: 'flow' },
    lockedParams: {},
    caGrid: null,
    enabledAssets: { ...initialEnabledAssets },
  };
}

export function captureSnapshot(state) {
  return {
    seed: state.seed,
    seedOffsets: normalizeSeedOffsets(state.seedOffsets),
    paletteId: state.paletteId,
    paletteOverrides: state.paletteOverrides,
    layoutParams: state.layoutParams,
    lockedParams: state.lockedParams,
    caGrid: state.caGrid,
    enabledAssets: state.enabledAssets,
  };
}

// Auto names (baked KC-n / FX n, 'Layer N', copies) carry no information the
// position doesn't, and go stale when a delete shifts the stack.
const AUTO_LAYER_NAME = /^(?:KC-\d+|PT-\d+|FX \d+|M \d+|Layer(?: \d+)?)$|\scopy$/;

/** Positional label (KC-n / FX n / M n) — the one naming source; a real rename shows as 'KC-n · name'. */
export function displayLayerName(layer, ordinal) {
  if (!layer) return '';
  const base = isFxLayer(layer)
    ? `FX ${ordinal}`
    : isMathLayer(layer)
      ? `M ${ordinal}`
      : isPatternLayer(layer)
        ? `PT-${ordinal}`
        : `KC-${ordinal}`;
  const n = typeof layer.name === 'string' ? layer.name.trim() : '';
  return !n || AUTO_LAYER_NAME.test(n) ? base : `${base} · ${n}`;
}

const INITIAL_LAYER_ID = 'layer-1';

export const createLayersSlice = (set) => ({
  layers: [
    {
      id: INITIAL_LAYER_ID,
      name: 'KC-1',
      type: 'content',
      visible: true,
      layerBlendMode: 'normal',
      layerOpacity: 1,
      patch: { mode: 'off', to: null, strength: 0.16 },
    },
  ],
  activeLayerId: INITIAL_LAYER_ID,
  layerSnapshots: {},
  soloStash: null,
  selectedFxLayerId: null,
  selectedMathLayerId: null,
  selectedPatternLayerId: null, // #1099 — the PATTERN track whose editor is open (like selectedFxLayerId)
  // #1014 (mockup C rebuild) — "last-used defaults" for the per-section "+".
  // Updated ONLY by real user "+" taps / chooser picks (addLayer/addFxLayer
  // with a family). Boot/shuffle system arms build their layers directly in
  // layoutSlice, so they never touch these.
  // - KC: blend modes are free — one-tap replays the last-used blend.
  // - FX: one-tap replays the last-used kind as the new layer's first pick.
  //   (#520/#732 once bound each FX ordinal to one family and replayed only
  //   in-family kinds; #1609 D6 killed the binding — picks are free, so any
  //   last-used menu kind can arm the one FX layer.)
  lastUsedContentBlend: null, // blend-mode string
  lastUsedFxKind: null, // fx-kind string

  addLayer: (family) =>
    set((state) => {
      // #1609 (D3/D4) — the content cap counts KC tracks only: PATTERN
      // strata are ground beneath the content stratum, outside the count.
      // #2038 — the cap is 1: a second KC track is refused here, always.
      const content = state.layers.filter(isKcLayer).length;
      if (content >= MAX_CONTENT_TRACKS) return {};
      // #342 — tape pre-flight: refuse rather than let the governor's shed
      // ladder silently degrade the render to absorb a track the tape can't
      // afford. isTapeFull is always visible on the PLAY readout (TapeCounter),
      // so the refusal is never a silent dead click.
      if (isTapeFull(state)) return {};
      const id = makeLayerId();
      const snapshot = freshSnapshot((Math.random() * 0xffffffff) | 0);
      const name = `KC-${state.layers.filter(isKcLayer).length + 1}`;
      // #1014 (mockup C) — one-tap "+" replays the last-used blend; a
      // chooser pick (family = blend mode) arms with it AND records it.
      const picked = typeof family === 'string' && BLEND_MODES.includes(family);
      const layerBlendMode = picked ? family : (state.lastUsedContentBlend ?? 'normal');
      return {
        ...pushToUndo(state, true, UNDO_KIND_LAYERS),
        // #2038 — the fixed order: the new stratum seats into the content
        // band (below FX/MATH), never appended above the grade.
        layers: canonicalStrataOrder([
          ...state.layers,
          {
            id,
            name,
            type: 'content',
            visible: true,
            layerBlendMode,
            layerOpacity: 1,
            patch: { mode: 'off', to: null, strength: 0.16 },
          },
        ]).layers,
        layerSnapshots: { ...state.layerSnapshots, [state.activeLayerId]: captureSnapshot(state) },
        activeLayerId: id,
        ...(picked ? { lastUsedContentBlend: family } : null),
        ...snapshot,
      };
    }),

  // #1097 — PATTERN tracks. They share the tape pre-flight with KC tracks, never
  // become the active layer, and keep their parameters on the layer. A new one is added as ground (#1183). Seed is a stored integer; SHUFFLE
  // writes a new one (the DROP gate that decides WHEN is #1100). Every write goes through sanitizePattern.
  // #1609 (D4) — a pattern spends no skeleton slot: the gate is the document
  // bound (MAX_LAYERS), not the content cap it used to share.
  addPatternLayer: (mode) =>
    set((state) => {
      if (state.layers.length >= MAX_LAYERS) return {};
      if (isTapeFull(state)) return {}; // #342 — same pre-flight as addLayer
      const id = makeLayerId();
      const n = state.layers.filter(isPatternLayer).length + 1;
      const pattern = defaultPattern(mode, (Math.random() * 0xffffffff) >>> 0);
      // #1183 — a pattern is GROUND, not an overlay: it lands directly BELOW the lowest KC track (bottom -> top), so
      // the marks rest on it straight away and it is their nearest ground. Above any pattern already down there, so the
      // new one is the one you see. (It used to be appended on top, which read as "a 2D overlay".)
      const layer = {
        id,
        name: `PT-${n}`,
        type: 'pattern',
        visible: true,
        layerBlendMode: 'normal',
        layerOpacity: 1,
        pattern,
      };
      const firstKc = state.layers.findIndex(isKcLayer);
      const at = firstKc < 0 ? 0 : firstKc;
      return {
        ...pushToUndo(state, true, UNDO_KIND_LAYERS),
        layers: [...state.layers.slice(0, at), layer, ...state.layers.slice(at)],
        selectedPatternLayerId: id,
      };
    }),

  selectPatternLayer: (id) =>
    set((state) => {
      const l = state.layers.find((x) => x.id === id);
      return { selectedPatternLayerId: l && isPatternLayer(l) ? id : null };
    }),

  setPatternParam: (id, key, value) =>
    set((state) => {
      const target = state.layers.find((l) => l.id === id);
      if (!target || !isPatternLayer(target) || !PATTERN_PARAM_KEYS.includes(key)) return {};
      const next = sanitizePattern({ ...target.pattern, [key]: value });
      if (next[key] === target.pattern?.[key]) return {};
      return {
        ...pushToUndo(state, false, UNDO_KIND_LAYERS), // slider-driven: one drag is one undo entry
        layers: state.layers.map((l) => (l.id === id ? { ...l, pattern: next } : l)),
      };
    }),

  setPatternMode: (id, mode) =>
    set((state) => {
      const target = state.layers.find((l) => l.id === id);
      if (!target || !isPatternLayer(target)) return {};
      const prev = sanitizePattern(target.pattern);
      const next = sanitizePattern({ ...prev, mode });
      if (next.mode === prev.mode) return {};
      // A density the user never touched follows the new mode's own default (QUILT 8, GLYPH 4, FIELD 6).
      if (prev.density === PATTERN_DEFAULT_DENSITY[prev.mode]) next.density = PATTERN_DEFAULT_DENSITY[next.mode];
      return {
        ...pushToUndo(state, true, UNDO_KIND_LAYERS),
        layers: state.layers.map((l) => (l.id === id ? { ...l, pattern: next } : l)),
      };
    }),

  shufflePattern: (id) =>
    set((state) => {
      const target = state.layers.find((l) => l.id === id);
      if (!target || !isPatternLayer(target)) return {};
      const prev = sanitizePattern(target.pattern);
      let seed = (Math.random() * 0xffffffff) >>> 0;
      if (seed === prev.seed) seed = (seed + 1) >>> 0;
      return {
        ...pushToUndo(state, true, UNDO_KIND_LAYERS),
        layers: state.layers.map((l) => (l.id === id ? { ...l, pattern: { ...prev, seed } } : l)),
      };
    }),

  setLayerPatch: (id, patch) =>
    set((state) => {
      const target = state.layers.find((l) => l.id === id);
      if (!target || !isKcLayer(target)) return {};
      const mode = ['off', 'mod', 'field', 'feed'].includes(patch?.mode) ? patch.mode : 'off';
      // #457 — target by stable layer id, not an ordinal into whatever is
      // CURRENTLY visible: an ordinal silently retargets to a different
      // track the instant hide/solo/reorder/remove changes what sits at
      // that position elsewhere in the stack. An invalid/self/dangling id
      // falls back to the previous target rather than guessing a new one.
      const candidateTo = typeof patch?.to === 'string' ? patch.to : null;
      const to =
        candidateTo && candidateTo !== id && state.layers.some((l) => l.id === candidateTo && isKcLayer(l))
          ? candidateTo
          : (target.patch?.to ?? null);
      const prev = target.patch || {};
      const strength = Math.max(0, Math.min(1, Number(patch?.strength ?? prev.strength ?? 0.16)));
      return {
        ...pushToUndo(state, true, UNDO_KIND_LAYERS),
        layers: state.layers.map((l) => (l.id === id ? { ...l, patch: { mode, to, strength } } : l)),
      };
    }),

  duplicateLayer: (id) =>
    set((state) => {
      const src = state.layers.find((l) => l.id === id);
      if (!src) return {};
      if (isPatternLayer(src)) {
        // #1097 — a copy is the same pattern (same seed), no snapshot
        // #1609 (D4) — ground spends no skeleton slot: the document bound gates.
        if (state.layers.length >= MAX_LAYERS) return {};
        if (isTapeFull(state)) return {};
        const copy = {
          id: makeLayerId(),
          name: `${src.name} copy`,
          type: 'pattern',
          visible: src.visible,
          layerBlendMode: src.layerBlendMode,
          layerOpacity: src.layerOpacity,
          // #1834 — a copy is the same stratum: its FEEDS ACCUM flag rides
          // (key only while off, like the source).
          ...(src.feedsAccum === false ? { feedsAccum: false } : {}),
          // #2038 — its rotation rides the same way (key only while non-zero).
          ...(src.rotation ? { rotation: src.rotation } : {}),
          pattern: sanitizePattern(src.pattern),
        };
        const spliced = [...state.layers];
        spliced.splice(state.layers.findIndex((l) => l.id === id) + 1, 0, copy);
        return { ...pushToUndo(state, true, UNDO_KIND_LAYERS), layers: fxBeforeMath(spliced).layers };
      }
      const isFx = isFxLayer(src);
      const isMath = isMathLayer(src);
      const isAdj = isFx || isMath;
      // #1609 — DUP gates at the skeleton caps: KC counts KC tracks only
      // (D4: ground doesn't spend the slot); the one FX / one MATH layer
      // cannot be duplicated into a second.
      if (!isAdj && state.layers.filter(isKcLayer).length >= MAX_CONTENT_TRACKS) return {};
      if (isFx && state.layers.filter(isFxLayer).length >= MAX_FX_TRACKS) return {};
      if (isMath && state.layers.filter(isMathLayer).length >= MAX_MATH_TRACKS) return {};
      if (isTapeFull(state)) return {}; // #342 — same pre-flight as addLayer/addFxLayer
      const nid = makeLayerId();
      const snap = isAdj
        ? null
        : id === state.activeLayerId
          ? captureSnapshot(state)
          : state.layerSnapshots[id] || freshSnapshot(state.seed, state.seedOffsets);
      const copy = {
        id: nid,
        name: isFx
          ? `${src.name} copy`
          : isMath
            ? `${src.name} copy`
            : `KC-${state.layers.filter(isKcLayer).length + 1}`,
        type: isFx ? 'fx' : isMath ? 'math' : 'content',
        visible: src.visible,
        layerBlendMode: src.layerBlendMode,
        layerOpacity: src.layerOpacity,
        // #1834 — FEEDS ACCUM rides a duplicate like every other stratum
        // property (content only; FX/MATH never carry the flag).
        ...(!isAdj && src.feedsAccum === false ? { feedsAccum: false } : {}),
        patch: src.patch ? { ...src.patch } : { mode: 'off', to: null, strength: 0.16 },
        // #1814 — WET interaction mode rides a duplicate the same way
        // (key only while on, like the source). After `patch`: the
        // position projectNormalize assigns it, so a save → load →
        // save round trip stays byte-stable.
        ...(!isAdj && src.wetSoak === true ? { wetSoak: true } : {}),
        // #2038 — rotation rides a duplicate the same way (key only
        // while non-zero; projectNormalize assigns it last, after
        // wetSoak, so the round trip stays byte-stable).
        ...(src.rotation ? { rotation: src.rotation } : {}),
      };
      if (isAdj) copy.effects = structuredClone(src.effects || (isMath ? defaultMathEffects() : defaultFxEffects()));
      const i = state.layers.findIndex((l) => l.id === id);
      const spliced = [...state.layers];
      spliced.splice(i + 1, 0, copy);
      const layers = fxBeforeMath(spliced).layers; // #1048 — a copy never breaks FX-before-MATH
      if (isFx) return { ...pushToUndo(state, true, UNDO_KIND_LAYERS), layers, selectedFxLayerId: nid };
      if (isMath) return { ...pushToUndo(state, true, UNDO_KIND_LAYERS), layers, selectedMathLayerId: nid };
      return {
        ...pushToUndo(state, true, UNDO_KIND_LAYERS),
        layers,
        layerSnapshots: { ...state.layerSnapshots, [nid]: structuredClone(snap) },
      };
    }),

  // Solo is among KC tracks: adjustment tracks (FX/MATH) are never soloed
  // or hidden by a KC solo, and un-solo restores the visibility the user had
  // before soloing (`soloStash`, ephemeral — not in the project doc or undo
  // entries; without it un-solo falls back to showing every KC track).
  // #1010 — MATH solo is the exception: soloing a MATH track shows the
  // grade's contribution only (the renderer seeds its wrap with neutral
  // mid-grey), so content and FX hide and only the soloed MATH track stays.
  soloLayer: (id) =>
    set((state) => {
      const target = state.layers.find((l) => l.id === id);
      if (!target || isFxLayer(target)) return {};
      const push = pushToUndo(state, true, UNDO_KIND_LAYERS);
      if (isMathLayer(target)) {
        const soloed = target.visible && state.layers.every((l) => l.id === id || !l.visible);
        if (soloed) {
          const stash = state.soloStash?.id === id ? state.soloStash.visible : null;
          return {
            ...push,
            soloStash: null,
            layers: state.layers.map((l) => ({ ...l, visible: l.id === id || (!!stash && stash[l.id] !== false) })),
          };
        }
        const visible = Object.fromEntries(state.layers.map((l) => [l.id, l.visible]));
        return {
          ...push,
          soloStash: { id, visible },
          layers: state.layers.map((l) => ({ ...l, visible: l.id === id })),
        };
      }
      const content = state.layers.filter((l) => !isAdjustmentLayer(l));
      const soloed = target.visible && content.every((l) => l.id === id || !l.visible);
      if (soloed) {
        const stash = state.soloStash?.id === id ? state.soloStash.visible : null;
        return {
          ...push,
          soloStash: null,
          layers: state.layers.map((l) =>
            isAdjustmentLayer(l) ? l : { ...l, visible: l.id === id || !stash || stash[l.id] !== false },
          ),
        };
      }
      const visible = Object.fromEntries(content.map((l) => [l.id, l.visible]));
      return {
        ...push,
        soloStash: { id, visible },
        layers: state.layers.map((l) => (isAdjustmentLayer(l) ? l : { ...l, visible: l.id === id })),
      };
    }),

  removeLayer: (id) =>
    set((state) => {
      const target = state.layers.find((l) => l.id === id);
      if (!target) return {};
      if (isKcLayer(target) && state.layers.filter(isKcLayer).length <= 1) return {}; // the last KC track stays (it owns the seed and the BUILD sliders)
      removePatchSample(id); // #1246 — the patch-diagnostic sample dies with its layer
      removeSliceSample(id); // #2778 — drop slicer drive diagnostic with its layer
      // Clear patch.to pointing at the removed track (same rule as projectNormalize on load).
      const layers = state.layers
        .filter((l) => l.id !== id)
        .map((l) => (l.patch?.to === id ? { ...l, patch: { ...l.patch, to: null } } : l));
      const snapshots = { ...state.layerSnapshots };
      delete snapshots[id];
      const selectedFxLayerId = state.selectedFxLayerId === id ? null : state.selectedFxLayerId;
      const selectedMathLayerId = state.selectedMathLayerId === id ? null : state.selectedMathLayerId;
      const selectedPatternLayerId = state.selectedPatternLayerId === id ? null : state.selectedPatternLayerId;
      if (id !== state.activeLayerId)
        return {
          ...pushToUndo(state, true, UNDO_KIND_LAYERS),
          layers,
          layerSnapshots: snapshots,
          selectedFxLayerId,
          selectedMathLayerId,
          selectedPatternLayerId,
        };
      const nextActive = layers.find(isKcLayer) || layers[0];
      const nextSnapshot = snapshots[nextActive.id] || freshSnapshot(state.seed, state.seedOffsets);
      delete snapshots[nextActive.id];
      return {
        ...pushToUndo(state, true, UNDO_KIND_LAYERS),
        layers,
        layerSnapshots: snapshots,
        activeLayerId: nextActive.id,
        selectedFxLayerId,
        selectedMathLayerId,
        selectedPatternLayerId,
        ...nextSnapshot,
      };
    }),

  setActiveLayer: (id) =>
    set((state) => {
      if (id === state.activeLayerId) return {};
      const target = state.layers.find((l) => l.id === id);
      if (!target || !isKcLayer(target)) return {};
      const snapshot = state.layerSnapshots[id] || freshSnapshot(state.seed, state.seedOffsets);
      return {
        activeLayerId: id,
        layerSnapshots: { ...state.layerSnapshots, [state.activeLayerId]: captureSnapshot(state) },
        ...snapshot,
      };
    }),

  reorderLayer: (id, delta) =>
    set((state) => {
      const i = state.layers.findIndex((l) => l.id === id);
      const j = i + delta;
      if (i < 0 || j < 0 || j >= state.layers.length) return {};
      // #732 — adjustment tracks (FX+MATH) stay above KC tracks. Array is
      // bottom→top. #1048 — FX never crosses MATH: the tone grade folds last.
      const a = state.layers[i];
      const b = state.layers[j];
      if (!canTrade(a, b)) return {};
      const layers = [...state.layers];
      [layers[i], layers[j]] = [layers[j], layers[i]];
      return { ...pushToUndo(state, true, UNDO_KIND_LAYERS), layers };
    }),

  // #1014 (mockup C) — the sectioned stack moves rows within their section:
  // swap two layers' flat positions directly (one undo entry). Same class
  // rule as reorderLayer (#732): content never crosses the adjustment line.
  swapLayerPositions: (idA, idB) =>
    set((state) => {
      const i = state.layers.findIndex((l) => l.id === idA);
      const j = state.layers.findIndex((l) => l.id === idB);
      if (i < 0 || j < 0 || i === j) return {};
      const a = state.layers[i];
      const b = state.layers[j];
      if (!canTrade(a, b)) return {};
      const layers = [...state.layers];
      [layers[i], layers[j]] = [layers[j], layers[i]];
      return { ...pushToUndo(state, true, UNDO_KIND_LAYERS), layers };
    }),

  toggleLayerVisible: (id) =>
    set((state) => ({
      ...pushToUndo(state, true, UNDO_KIND_LAYERS),
      layers: state.layers.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)),
    })),
  // #1834 (#1806 slice 3) — FEEDS ACCUM: the per-stratum flag the recipe
  // honours (slice 2). The key exists only while OFF — absence is the on
  // state — so toggling back on deletes the key rather than spelling
  // `true`: the store, the saved document and the contract all stay in
  // the one shape slice 2 defined, and an all-on project is byte-for-byte
  // the project it was before the flag existed. FX/MATH strata never
  // feed (they are transforms and finishes, not light sources), so the
  // toggle is a no-op on them — no key, no undo entry.
  toggleLayerFeedsAccum: (id) =>
    set((state) => {
      const target = state.layers.find((l) => l.id === id);
      if (!target || isAdjustmentLayer(target)) return {};
      return {
        ...pushToUndo(state, true, UNDO_KIND_LAYERS),
        layers: state.layers.map((l) => {
          if (l.id !== id) return l;
          if (l.feedsAccum === false) {
            const next = { ...l };
            delete next.feedsAccum;
            return next;
          }
          return { ...l, feedsAccum: false };
        }),
      };
    }),
  // #1814 — WET interaction mode: the per-stratum flag the composite
  // honours (WET_ENGINE Phase B). The key exists only while ON —
  // absence is the off state — so toggling back off deletes the key
  // rather than spelling `false`: the store, the saved document and
  // the contract all stay in the one shape the contract defined, and
  // an all-off project is byte-for-byte the project it was before the
  // mode existed. CONTENT strata only (isKcLayer): the mode modulates
  // a stratum's own marks' blending — PATTERN strata draw a field,
  // FX/MATH transform — so the toggle is a no-op on them: no key, no
  // undo entry.
  toggleLayerWetSoak: (id) =>
    set((state) => {
      const target = state.layers.find((l) => l.id === id);
      if (!target || !isKcLayer(target)) return {};
      return {
        ...pushToUndo(state, true, UNDO_KIND_LAYERS),
        layers: state.layers.map((l) => {
          if (l.id !== id) return l;
          if (l.wetSoak === true) {
            const next = { ...l };
            delete next.wetSoak;
            return next;
          }
          return { ...l, wetSoak: true };
        }),
      };
    }),
  renameLayer: (id, name) =>
    set((state) => ({
      ...pushToUndo(state, true, UNDO_KIND_LAYERS),
      layers: state.layers.map((l) => (l.id === id ? { ...l, name } : l)),
    })),
  setLayerBlendMode: (id, layerBlendMode) =>
    set((state) => ({
      ...pushToUndo(state, true, UNDO_KIND_LAYERS),
      layers: state.layers.map((l) => (l.id === id ? { ...l, layerBlendMode } : l)),
    })),
  setLayerOpacity: (id, layerOpacity) =>
    set((state) => ({
      ...pushToUndo(state, false, UNDO_KIND_LAYERS),
      layers: state.layers.map((l) => (l.id === id ? { ...l, layerOpacity } : l)),
    })),
  // #2038 — per-stratum rotation, the D7 reservation: detents 0/15/45/90
  // (stratumRotation.js). The key exists only while non-zero — setting 0
  // deletes it rather than spelling it, so an unrotated stratum is
  // byte-for-byte the stratum it was before the control existed (the
  // feedsAccum/wetSoak discipline). A non-detent value sanitizes to 0.
  // Any stratum type may rotate: content turns its marks, pattern its
  // field, FX/MATH their effect field.
  setLayerRotation: (id, rotation) =>
    set((state) => {
      const target = state.layers.find((l) => l.id === id);
      if (!target) return {};
      const deg = sanitizeStratumRotation(rotation);
      if (deg === sanitizeStratumRotation(target.rotation)) return {};
      return {
        ...pushToUndo(state, true, UNDO_KIND_LAYERS),
        layers: state.layers.map((l) => {
          if (l.id !== id) return l;
          if (deg === 0) {
            const next = { ...l };
            delete next.rotation;
            return next;
          }
          return { ...l, rotation: deg };
        }),
      };
    }),

  addFxLayer: (family) =>
    set((state) => {
      const fxCount = state.layers.filter(isFxLayer).length;
      if (fxCount >= MAX_FX_TRACKS) return {};
      if (isTapeFull(state)) return {}; // #342 — same pre-flight as addLayer
      const id = makeLayerId();
      // #1609 (D6) — picks are free: a chooser pick is any add-menu kind and
      // arms the one FX layer with it as its first effect; one-tap "+"
      // replays the last-used kind the same way, else the layer starts
      // empty. (#1014's ordinal family binding — the pick had to belong to
      // the new track's family slot — died with the track model.)
      const picked = typeof family === 'string' && FX_MENU_KINDS.includes(family);
      const kind = picked ? family : FX_MENU_KINDS.includes(state.lastUsedFxKind) ? state.lastUsedFxKind : null;
      const effects = kind ? [{ kind, params: defaultFxParams(kind) }] : [];
      if (kind) swapLedger.hand(id, kind, getMusicalTime().bar);
      return {
        ...pushToUndo(state, true, UNDO_KIND_LAYERS),
        // #1048 — a new FX track lands after the existing FX tracks and BELOW
        // every MATH track, so the tone grade stays last in the fold.
        layers: fxBeforeMath([
          ...state.layers,
          {
            id,
            name: `FX ${fxCount + 1}`,
            type: 'fx',
            visible: true,
            effects,
            layerBlendMode: 'normal',
            layerOpacity: 1,
          },
        ]).layers,
        selectedFxLayerId: id,
        ...(picked ? { lastUsedFxKind: family } : null),
      };
    }),

  setSelectedFxLayer: (id) =>
    set((state) => {
      const l = state.layers.find((x) => x.id === id);
      return { selectedFxLayerId: l && isFxLayer(l) ? id : null };
    }),

  fxEffectAdd: (layerId, kind) =>
    set((state) => {
      const params = defaultFxParams(kind);
      if (!params) return {};
      swapLedger.hand(layerId, kind, getMusicalTime().bar);
      return {
        ...pushToUndo(state, true, UNDO_KIND_LAYERS),
        layers: state.layers.map((l) => {
          if (l.id !== layerId || !isFxLayer(l)) return l;
          // #1609 (D6): free picks — reject only what the offer-list rejects
          // (kind already in the layer, or the layer already holds
          // MAX_FX_EFFECTS). #520's one-per-slot rejection died with it.
          if (!availableFxKinds(l.effects).includes(kind)) return l;
          // Insert at the correct rack position so EF-1..EF-4 order is maintained.
          const effects = [...(l.effects || [])];
          effects.splice(fxEffectInsertIndex(kind, l.effects), 0, { kind, params });
          return { ...l, effects };
        }),
      };
    }),

  fxEffectRemove: (layerId, index) =>
    set((state) => {
      const layers = state.layers.map((l) => {
        if (l.id !== layerId || !isFxLayer(l)) return l;
        const effects = [...(l.effects || [])];
        if (index < 0 || index >= effects.length) return l;
        const removed = effects[index];
        swapLedger.off(removed.kind, getMusicalTime().bar); // #2707: and it does not come straight back
        effects.splice(index, 1);
        if (removed.kind === 'slice' && !effects.some((e) => e?.kind === 'slice')) removeSliceSample(layerId); // #2778
        return { ...l, effects };
      });
      if (JSON.stringify(layers) === JSON.stringify(state.layers)) return {};
      return { ...pushToUndo(state, true, UNDO_KIND_LAYERS), layers };
    }),

  fxEffectReorder: (layerId, index, delta) =>
    set((state) => {
      const layers = state.layers.map((l) => {
        if (l.id !== layerId || !isFxLayer(l)) return l;
        const effects = [...(l.effects || [])];
        const j = index + delta;
        if (index < 0 || index >= effects.length || j < 0 || j >= effects.length) return l;
        [effects[index], effects[j]] = [effects[j], effects[index]];
        return { ...l, effects };
      });
      if (JSON.stringify(layers) === JSON.stringify(state.layers)) return {};
      return { ...pushToUndo(state, true, UNDO_KIND_LAYERS), layers };
    }),

  fxEffectSetParam: (layerId, index, key, value) =>
    set((state) => {
      const layers = state.layers.map((l) => {
        if (l.id !== layerId || !isFxLayer(l)) return l;
        const effects = [...(l.effects || [])];
        const fx = effects[index];
        if (!fx) return l;
        const pdef = FX_EFFECT_DEFS[fx.kind]?.params[key];
        if (!pdef) return l;
        const v = Number(value);
        const clamped = Number.isFinite(v) ? Math.min(pdef.max, Math.max(pdef.min, v)) : pdef.def;
        if (fx.params?.[key] !== clamped) swapLedger.hand(layerId, fx.kind, getMusicalTime().bar);
        effects[index] = { ...fx, params: { ...fx.params, [key]: clamped } };
        return { ...l, effects };
      });
      if (JSON.stringify(layers) === JSON.stringify(state.layers)) return {};
      return { ...pushToUndo(state, false, UNDO_KIND_LAYERS), layers };
    }),

  // #1010 — MATH track actions. Same grammar as the FX actions above; the
  // chain holds math ops ({ kind, params, mod }) instead of FX kinds.
  addMathLayer: () =>
    set((state) => {
      const mathCount = state.layers.filter(isMathLayer).length;
      if (mathCount >= MAX_MATH_TRACKS) return {};
      if (isTapeFull(state)) return {}; // #342 — same pre-flight as addLayer/addFxLayer
      const id = makeLayerId();
      const layers = fxBeforeMath([
        ...state.layers,
        {
          id,
          name: `M ${mathCount + 1}`,
          type: 'math',
          visible: true,
          effects: defaultMathEffects(),
          layerBlendMode: 'normal',
          layerOpacity: 1,
        },
      ]).layers;
      return { ...pushToUndo(state, true, UNDO_KIND_LAYERS), layers, selectedMathLayerId: id };
    }),

  setSelectedMathLayer: (id) =>
    set((state) => {
      const l = state.layers.find((x) => x.id === id);
      return { selectedMathLayerId: l && isMathLayer(l) ? id : null };
    }),

  mathEffectAdd: (layerId, kind) =>
    set((state) => {
      const params = defaultMathParams(kind);
      if (!params) return {};
      return {
        ...pushToUndo(state, true, UNDO_KIND_LAYERS),
        layers: state.layers.map((l) => {
          if (l.id !== layerId || !isMathLayer(l)) return l;
          // #1609 (D5) — the chain is capped at MAX_MATH_OPS: a full chain
          // refuses the add (the editor stops offering before this bites).
          if ((l.effects || []).length >= MAX_MATH_OPS) return l;
          return { ...l, effects: [...(l.effects || []), { kind, params, mod: {} }] };
        }),
      };
    }),

  mathEffectRemove: (layerId, index) =>
    set((state) => {
      const layers = state.layers.map((l) => {
        if (l.id !== layerId || !isMathLayer(l)) return l;
        const effects = [...(l.effects || [])];
        if (index < 0 || index >= effects.length) return l;
        effects.splice(index, 1);
        return { ...l, effects };
      });
      if (JSON.stringify(layers) === JSON.stringify(state.layers)) return {};
      return { ...pushToUndo(state, true, UNDO_KIND_LAYERS), layers };
    }),

  mathEffectReorder: (layerId, index, delta) =>
    set((state) => {
      const layers = state.layers.map((l) => {
        if (l.id !== layerId || !isMathLayer(l)) return l;
        const effects = [...(l.effects || [])];
        const j = index + delta;
        if (index < 0 || index >= effects.length || j < 0 || j >= effects.length) return l;
        [effects[index], effects[j]] = [effects[j], effects[index]];
        return { ...l, effects };
      });
      if (JSON.stringify(layers) === JSON.stringify(state.layers)) return {};
      return { ...pushToUndo(state, true, UNDO_KIND_LAYERS), layers };
    }),

  mathEffectSetKind: (layerId, index, kind) =>
    set((state) => {
      const params = defaultMathParams(kind);
      if (!params) return {};
      const layers = state.layers.map((l) => {
        if (l.id !== layerId || !isMathLayer(l)) return l;
        const effects = [...(l.effects || [])];
        if (index < 0 || index >= effects.length) return l;
        effects[index] = { kind, params, mod: {} };
        return { ...l, effects };
      });
      if (JSON.stringify(layers) === JSON.stringify(state.layers)) return {};
      return { ...pushToUndo(state, true, UNDO_KIND_LAYERS), layers };
    }),

  mathEffectSetParam: (layerId, index, key, value) =>
    set((state) => {
      const layers = state.layers.map((l) => {
        if (l.id !== layerId || !isMathLayer(l)) return l;
        const effects = [...(l.effects || [])];
        const fx = effects[index];
        if (!fx) return l;
        const pdef = MATH_EFFECT_DEFS[fx.kind]?.params[key];
        if (!pdef) return l;
        const v = Number(value);
        const rounded = pdef.type === 'int' && Number.isFinite(v) ? Math.round(v) : v;
        const clamped = Number.isFinite(rounded) ? Math.min(pdef.max, Math.max(pdef.min, rounded)) : pdef.def;
        effects[index] = { ...fx, params: { ...fx.params, [key]: clamped } };
        return { ...l, effects };
      });
      if (JSON.stringify(layers) === JSON.stringify(state.layers)) return {};
      return { ...pushToUndo(state, false, UNDO_KIND_LAYERS), layers };
    }),

  mathEffectSetMod: (layerId, index, key, mod) =>
    set((state) => {
      const layers = state.layers.map((l) => {
        if (l.id !== layerId || !isMathLayer(l)) return l;
        const effects = [...(l.effects || [])];
        const fx = effects[index];
        if (!fx || !MATH_EFFECT_DEFS[fx.kind]?.params[key]) return l;
        const src = mod === 'none' || mod == null ? null : String(mod);
        if (src && !MATH_MOD_SOURCES.includes(src)) return l;
        const clean = { ...(fx.mod || {}) };
        if (!src) delete clean[key];
        else clean[key] = src;
        effects[index] = { ...fx, mod: clean };
        return { ...l, effects };
      });
      if (JSON.stringify(layers) === JSON.stringify(state.layers)) return {};
      return { ...pushToUndo(state, false, UNDO_KIND_LAYERS), layers };
    }),
});
