// renderStill.mjs — THE render-still action (#2674).
//
// One action, two doors: the Pipeline panel's RENDER STILL button and the
// canvas header's camera button both call runRenderStill. There is no
// second implementation of this path for a surface to drift into — the
// header button is a shortcut surface for the panel's action, not a copy
// of it (the wiring is pinned by renderStill.selfcheck.mjs).
//
// The action owns the shared in-flight flag: it emits EXPORT_RENDERING
// exactly as PipelinePanel's setRendering wrapper does, so every surface
// watching the store's isRendering sees the same honest state whichever
// door started the render — and both doors disable while it is in flight.
import { emit, Events } from '../composition/eventBus.js';
import { renderFinal } from './useMediaExport.js';
import { resolutionLabel } from '../data/quality.js';

// Runs one final still at the CURRENT export settings (resolution scale,
// seed, ACCUM on/off — all read by the caller from the same store the
// Pipeline panel reads). Returns true when a render ran, false when the
// call was a no-op (a render already in flight) or the render failed.
// Failures go to onError(message) after the console.warn, so each surface
// can surface them its own way (#570: fail loudly, never silently).
export async function runRenderStill({
  glLoopRef,
  palette,
  seed,
  layoutParams,
  exportResolution,
  accumOn,
  isRendering,
  onError,
}) {
  if (isRendering) return false;
  emit(Events.EXPORT_RENDERING, { rendering: true, kind: 'still' });
  try {
    // One instrument: finals capture the live GL frame as-is — with ACCUM
    // on, the captured frame is the trail buffer (history is pixels).
    await renderFinal({
      loopRef: glLoopRef,
      resolution: exportResolution,
      seedStr: seed.toString(16),
      onThumbnail: (thumb) => {
        emit(Events.EXPORT_SNAPSHOT, {
          seed,
          format: 'PNG',
          resolution: accumOn
            ? `${resolutionLabel(exportResolution)} · ACCUM`
            : `${resolutionLabel(exportResolution)} · FINAL`,
          timestamp: new Date().toISOString().slice(11, 19),
          config: {
            layout: { ...layoutParams },
            palette: { id: palette.id },
            ...(accumOn ? { accum: true } : {}),
          },
          thumb,
        });
      },
    });
    return true;
  } catch (e) {
    console.warn('[RENDER]', e);
    if (onError) onError(e && e.message ? e.message : String(e));
    return false;
  } finally {
    emit(Events.EXPORT_RENDERING, { rendering: false, kind: null });
  }
}
