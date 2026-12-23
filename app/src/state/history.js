// Bounded global undo for parameter, layer, and palette actions (#223).
//
// Declared up front — the two bounds every entry lives under:
//   UNDO_MAX_DEPTH — max entries kept on the undo stack (50)
//   UNDO_MAX_BYTES — max estimated JSON bytes across the undo stack (8 MiB)
// When a push would exceed either bound, the oldest entries are evicted
// first. A single entry larger than the byte cap is still kept (one deep
// undo beats none); the depth cap always applies.
//
// Two entry kinds share the one stack:
//   'edit'   — a parameter/seed/palette edit on one layer. Undo/redo apply
//              only when that layer is active (#92: one layer's values must
//              never land on another). Mismatched top entry = no-op, no pop.
//   'layers' — a layer structure/descriptor action (add/duplicate/remove/
//              reorder, visibility, blend, opacity, FX stack). Always
//              applies: the entry holds the whole pre-action document, so
//              each layer's content is restored onto its own layer.
//   'shelf'  — a Keeps fill (#1590, spec S7: a fill is one undo step).
//              Always applies: the entry holds the whole shelf state
//              (keeps, stage, history), restored and re-persisted by
//              layoutSlice's undo/redo like the layers kind restores
//              its document.
//
// Per-frame live tweaks (audio stimulus, beat pulse, fps, morph lerp
// frames via setLayoutParams, the running loop) never call pushToUndo —
// only discrete user actions do. Slider-driven actions pass force=false
// and share the 800ms debounce so one drag is one entry.

export const UNDO_MAX_DEPTH = 50;
export const UNDO_MAX_BYTES = 8 * 1024 * 1024;
export const UNDO_DEBOUNCE_MS = 800;

export const UNDO_KIND_EDIT = 'edit';
export const UNDO_KIND_LAYERS = 'layers';
export const UNDO_KIND_SHELF = 'shelf';
// #2322 — a recipe applied to the stage. The entry holds the WHOLE scene document (`sceneOf`, so a field that joins
// DOC_FIELD_CLASS is undoable with no change here), because the content fields every entry carries stop at the seed,
// palette, layout, cast and sun: world, constructs, kinemes, canvas and kits would not come back on Cmd-Z.
export const UNDO_KIND_SCENE = 'scene';

let lastPushTime = 0;

function deep(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

let settle = null;
/**
 * A persona's move eases in over a bar (curator/trioLive.js). An undo entry taken half way holds where the move is going,
 * never a value nobody chose. fn(state) => the fields that are still moving, at their final values, or null.
 */
export function setUndoSettle(fn) {
  settle = typeof fn === 'function' ? fn : null;
}
const loans = new Set();
/**
 * A persona may borrow a control for a while (curator/specialtyLive.js). An undo entry holds the artist's own value, not
 * the borrowed one. Same shape as setUndoSettle; any number may stand. Returns the call that takes it off.
 */
export function addUndoSettle(fn) {
  loans.add(fn);
  return () => {
    loans.delete(fn);
  };
}
/** The state as an undo entry should hold it. The scene entries build their own document and ask for it too. */
export const settledForUndo = (state) => {
  let out = state;
  for (const fn of [settle, ...loans]) {
    const moving = fn && fn(out);
    if (moving) out = { ...out, ...moving };
  }
  return out;
};

/**
 * Capture the undoable document state. 'edit' entries carry the active
 * layer's content; 'layers' entries carry that plus the whole layer
 * structure (layers, activeLayerId, per-layer snapshots). Field list
 * mirrors captureSnapshot in slices/layersSlice.js.
 */
export function captureUndoEntry(now, kind = UNDO_KIND_EDIT, scene = null) {
  const state = settledForUndo(now);
  const entry = {
    kind,
    layerId: state.activeLayerId,
    seed: state.seed,
    seedOffsets: deep(state.seedOffsets),
    paletteId: state.paletteId,
    paletteOverrides: deep(state.paletteOverrides),
    layoutParams: deep(state.layoutParams),
    lockedParams: deep(state.lockedParams),
    caGrid: deep(state.caGrid),
    enabledAssets: deep(state.enabledAssets),
    light: deep(state.light ?? null), // #594 scene sun
    audioRoutes: deep(state.audioRoutes ?? null), // #790 scene audio routes
  };
  if (kind === UNDO_KIND_LAYERS) {
    entry.layers = deep(state.layers);
    entry.activeLayerId = state.activeLayerId;
    entry.layerSnapshots = deep(state.layerSnapshots);
  }
  if (kind === UNDO_KIND_SCENE) {
    entry.scene = deep(scene); // the caller hands over sceneOf(state): this file must not import projectDocument (a cycle through midi/targets → voiceSlice → history)
  }
  if (kind === UNDO_KIND_SHELF) {
    entry.shelf = {
      keeps: deep(state.keeps || []),
      keepStage: deep(state.keepStage || []),
      shelfHistory: deep(state.shelfHistory || []),
      // #1591: the disk tier rides the shelf's undo — a fill that
      // imported disk keeps is exactly one undo step (S7), and undo
      // returns the record to the disk side of the store (its file
      // was never deleted; the folder copy stays a fossil either way).
      shelfDiskRecords: deep(state.shelfDiskRecords || {}),
      shelfDiskStubs: deep(state.shelfDiskStubs || {}),
      shelfDiskRoot: state.shelfDiskRoot ?? null,
    };
  }
  // Estimated serialized size, for the byte cap. Stored on the entry so
  // totals stay exact as entries move between the undo and redo stacks.
  entry.bytes = JSON.stringify(entry).length;
  return entry;
}

/** Content signature for the no-change dedupe. */
function entrySignature(entry) {
  return JSON.stringify([
    entry.kind,
    entry.layerId,
    entry.seed,
    entry.paletteId,
    entry.paletteOverrides,
    entry.layoutParams,
    entry.lockedParams,
    entry.caGrid,
    entry.enabledAssets,
    entry.audioRoutes, // #790: a routes-only edit must not be deduped out of undo
    entry.seedOffsets,
    entry.layers,
    entry.activeLayerId,
    entry.layerSnapshots,
    entry.shelf ?? null, // #1590: a shelf-only change must not dedupe away
    entry.scene ?? null, // #2322: a recipe that changes only the world must not dedupe away
  ]);
}

function stackBytes(stack) {
  let n = 0;
  for (const e of stack) n += e.bytes || 0;
  return n;
}

/**
 * Enforce both caps on a stack, oldest-first. Exported for the selfcheck.
 * Never drops the newest entry, even if it alone exceeds the byte cap.
 */
export function trimUndoStack(stack) {
  let trimmed = stack;
  while (trimmed.length > 1 && (trimmed.length > UNDO_MAX_DEPTH || stackBytes(trimmed) > UNDO_MAX_BYTES)) {
    trimmed = trimmed.slice(1);
  }
  if (trimmed.length > UNDO_MAX_DEPTH) trimmed = trimmed.slice(-UNDO_MAX_DEPTH);
  return trimmed;
}

export function pushToUndo(state, force = false, kind = UNDO_KIND_EDIT, scene = null) {
  const now = Date.now();
  if (!force && now - lastPushTime < UNDO_DEBOUNCE_MS) {
    // Debounced slider tick: not an entry, but it does invalidate redo —
    // the value moved on without a new undo point, so redo history built
    // on the old value no longer applies.
    return { historyRedoStack: [] };
  }

  const current = captureUndoEntry(state, kind, scene);

  // Defensive: slice unit tests drive the actions with partial mock state
  // that has no history stacks — pushing there must not crash.
  const undoStack = state.historyUndoStack || [];
  const last = undoStack[undoStack.length - 1];
  if (last && entrySignature(last) === entrySignature(current)) {
    return {};
  }

  // Only slider ticks arm the debounce; a forced (structural) push resets it so the
  // next drag starts a fresh step instead of being swallowed by the last push.
  lastPushTime = force ? 0 : now;
  return {
    historyUndoStack: trimUndoStack([...undoStack, current]),
    historyRedoStack: [],
  };
}

/** A top entry applies if it is structural, or its layer is active (#92). */
export function entryApplies(entry, activeLayerId) {
  return (
    !!entry &&
    (entry.kind === UNDO_KIND_LAYERS ||
      entry.kind === UNDO_KIND_SHELF ||
      entry.kind === UNDO_KIND_SCENE || // #2322 — it holds the whole scene, every layer lands back on its own
      entry.layerId === activeLayerId)
  );
}

/**
 * Content fields an 'edit' undo/redo restores. 'layers' entries restore
 * these plus the structure fields (see layoutSlice undo/redo).
 */
export function editRestoreFields(entry) {
  return {
    seed: entry.seed,
    seedOffsets: entry.seedOffsets ?? { spatial: 0, color: 0, asset: 0, noise: 0 },
    paletteId: entry.paletteId,
    paletteOverrides: entry.paletteOverrides ?? null,
    layoutParams: entry.layoutParams,
    lockedParams: entry.lockedParams,
    caGrid: entry.caGrid,
    enabledAssets: entry.enabledAssets,
    light: entry.light ?? null, // #594 — older entries predate the sun: off
    audioRoutes: entry.audioRoutes ?? null, // #790 — older entries: the default routes
  };
}

/** Structure fields a 'layers' undo/redo restores on top of the content. */
export function layersRestoreFields(entry) {
  return {
    layers: entry.layers,
    activeLayerId: entry.activeLayerId,
    layerSnapshots: entry.layerSnapshots,
  };
}

/** Shelf fields a 'shelf' undo/redo restores INSTEAD of the content. */
export function shelfRestoreFields(entry) {
  return entry && entry.shelf
    ? {
        keeps: entry.shelf.keeps,
        keepStage: entry.shelf.keepStage,
        shelfHistory: entry.shelf.shelfHistory,
        // #1591: present only on entries the K3 snapshot wrote; absent
        // fields restore nothing (an in-flight pre-K3 entry can't exist
        // across a deploy, but the guard keeps the contract total).
        ...(entry.shelf.shelfDiskRecords !== undefined ? { shelfDiskRecords: entry.shelf.shelfDiskRecords } : {}),
        ...(entry.shelf.shelfDiskStubs !== undefined ? { shelfDiskStubs: entry.shelf.shelfDiskStubs } : {}),
        ...(entry.shelf.shelfDiskRoot !== undefined ? { shelfDiskRoot: entry.shelf.shelfDiskRoot } : {}),
      }
    : {};
}
