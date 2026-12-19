// pointerBus.mjs — teamLab TL6.3 (#2748): where the pointer is on the canvas, for readers outside the live loop.
//
// The live loop reads the pointer from the canvas panel's own ref and stamps it on the recorded input (`attractor`); that path is
// untouched. The CULTURE dish steps in its own shell (hooks/useCultureWorld.js), which has no road to that ref, so the canvas
// viewport also leaves the point here. The handBus mirror's shape: one slot, the latest point wins, reading does not consume it.
//
// The point is a fraction of the canvas (0..1 on it, outside when the pointer hovers past its edge), so a reader with another
// extent maps it without knowing the canvas size. No clock, no dice, never part of a replay.

let point = null;

/** The pointer is at (x, y) canvas px on a canvasW x canvasH canvas; null, or anything not finite, is no pointer. */
export function publishPointer(p, canvasW, canvasH) {
  const ok = p && Number.isFinite(p.x) && Number.isFinite(p.y) && canvasW > 0 && canvasH > 0;
  point = ok ? { nx: p.x / canvasW, ny: p.y / canvasH } : null;
}

/** The latest pointer ({ nx, ny }) or null. */
export function peekPointer() {
  return point;
}
