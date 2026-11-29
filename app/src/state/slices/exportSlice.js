import { genId } from '../id.js';
import {
  INSTRUMENT_CANVAS,
  sanitizeCanvasSpec,
  CANVAS_PRESETS,
  readUserPresets,
  writeUserPresets,
} from '../../data/canvasPresets.js';
import { sanitizeStageMapping } from '../../panels/pipeline/stageMapping.mjs';

const MAX_SNAPSHOTS = 24;

export const createExportSlice = (set) => ({
  snapshots: [],
  exportResolution: 1,
  isRecording: false,
  isRendering: false,
  // #2508 — which render holds isRendering: 'still' | 'movie' | 'batch' | null.
  // The shared boolean alone made every consumer guess; the batch gate
  // blamed "Batch already running" for a movie take. Set by the render
  // that raises the flag, cleared with it.
  renderKind: null,
  canvasW: INSTRUMENT_CANVAS.w,
  canvasH: INSTRUMENT_CANVAS.h,
  canvasFps: INSTRUMENT_CANVAS.fps,
  canvasPresetId: INSTRUMENT_CANVAS.id,
  canvasAspectLock: true,
  stageMode: 'preview',
  stageBlackout: false,
  syphonOn: false,
  syphonName: 'Kinetic Curator',
  // #607 STAGE Phase B — live-output settings. Deliberately NOT part of the
  // project document: the stage is a performance-output concern, not the artwork.
  stageDisplayId: null,
  stageMapping: 'fit',
  stageTestPattern: false,
  stageError: null,
  userCanvasPresets: [],
  projectTitle: '', // #651 — optional title, used in export filenames

  setProjectTitle: (t) => set({ projectTitle: String(t ?? '').slice(0, 80) }),

  addSnapshot: (snap) =>
    set((state) => ({
      snapshots: [...state.snapshots, { id: genId(), ...snap }].slice(-MAX_SNAPSHOTS),
    })),
  removeSnapshot: (id) =>
    set((state) => ({
      snapshots: state.snapshots.filter((s) => s.id !== id),
    })),
  clearSnapshots: () => set({ snapshots: [] }),
  setExportResolution: (res) => set({ exportResolution: res }),
  setIsRecording: (recording) => set({ isRecording: recording }),
  // Accepts the legacy boolean or { rendering, kind } (#2508).
  setIsRendering: (rendering, kind) =>
    set(() => {
      const on = typeof rendering === 'object' && rendering !== null ? !!rendering.rendering : !!rendering;
      const rawKind = kind ?? (typeof rendering === 'object' && rendering !== null ? rendering.kind : null);
      const clean = on && ['still', 'movie', 'batch'].includes(rawKind) ? rawKind : null;
      return { isRendering: on, renderKind: clean };
    }),
  setCanvasSize: (w, h, presetId = 'custom') =>
    set(() => {
      const next = sanitizeCanvasSpec({ canvasW: w, canvasH: h, canvasPresetId: presetId });
      return { canvasW: next.canvasW, canvasH: next.canvasH, canvasPresetId: presetId };
    }),
  applyCanvasPreset: (id) =>
    set((s) => {
      const p = CANVAS_PRESETS.find((x) => x.id === id) || s.userCanvasPresets.find((x) => x.id === id);
      if (!p) return {};
      return { canvasW: p.w, canvasH: p.h, canvasFps: p.fps, canvasPresetId: p.id };
    }),
  loadUserCanvasPresets: () => set({ userCanvasPresets: readUserPresets() }),
  saveCanvasPreset: (label) =>
    set((s) => {
      const id = `mine-${Date.now()}`;
      const next = writeUserPresets([
        ...s.userCanvasPresets,
        { id, label, w: s.canvasW, h: s.canvasH, fps: s.canvasFps },
      ]);
      return { userCanvasPresets: next, canvasPresetId: id };
    }),
  deleteCanvasPreset: (id) =>
    set((s) => ({
      userCanvasPresets: writeUserPresets(s.userCanvasPresets.filter((p) => p.id !== id)),
    })),
  renameCanvasPreset: (id, label) =>
    set((s) => ({
      userCanvasPresets: writeUserPresets(s.userCanvasPresets.map((p) => (p.id === id ? { ...p, label } : p))),
    })),
  setCanvasFps: (fps) => set({ canvasFps: sanitizeCanvasSpec({ canvasFps: fps }).canvasFps }),
  setCanvasAspectLock: (on) => set({ canvasAspectLock: !!on }),
  swapCanvasOrientation: () =>
    set((s) => ({
      canvasW: s.canvasH,
      canvasH: s.canvasW,
      canvasPresetId: 'custom',
    })),
  setStageMode: (mode) => set({ stageMode: sanitizeCanvasSpec({ stageMode: mode }).stageMode }),
  setStageBlackout: (on) => set({ stageBlackout: !!on }),
  setStageDisplayId: (id) => set({ stageDisplayId: typeof id === 'string' && id ? id : null }),
  setStageMapping: (m) => set({ stageMapping: sanitizeStageMapping(m) }),
  setStageTestPattern: (on) => set({ stageTestPattern: !!on }),
  setStageError: (msg) => set({ stageError: typeof msg === 'string' && msg ? msg.slice(0, 300) : null }),
  setSyphonOn: (on) => set({ syphonOn: !!on }),
  setSyphonName: (name) => set({ syphonName: String(name || 'Kinetic Curator').slice(0, 64) }),
});
