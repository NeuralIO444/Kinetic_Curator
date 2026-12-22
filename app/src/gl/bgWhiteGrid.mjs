// bgWhiteGrid.mjs — #2911: bgWhiteScene's grid reading and wait bounds, pure so Node can pin them (no browser).

/** Stats of a presented grid `{ n, grid: [r,g,b, ...] }`: modal cell, share of cells off it, flatness metrics. */
export function gridStats(g) {
  if (!g) return null;
  const cells = [];
  for (let i = 0; i < g.grid.length; i += 3) cells.push([g.grid[i], g.grid[i + 1], g.grid[i + 2]]);
  const counts = new Map();
  for (const c of cells) {
    const k = c.map((v) => Math.round(v)).join(',');
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const modal = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])[0][0]
    .split(',')
    .map(Number);
  let dev = 0;
  for (const c of cells)
    if (Math.max(Math.abs(c[0] - modal[0]), Math.abs(c[1] - modal[1]), Math.abs(c[2] - modal[2])) > 25) dev++;
  const distinct = new Set(cells.map((c) => c.map((v) => Math.round(v / 8)).join(','))).size;
  let range = 0;
  for (let ch = 0; ch < 3; ch++) {
    const vals = cells.map((c) => c[ch]);
    range = Math.max(range, Math.max(...vals) - Math.min(...vals));
  }
  return { n: g.n, modal, devShare: dev / cells.length, distinct, range: Math.round(range) };
}

/** The accumFreezeClear flatness bar: a scene is standing (a blank reads distinct ~1, range ~0). */
export const standingScene = (s) => !!s && s.distinct >= 8 && s.range >= 40;

/**
 * The pin: a standing scene on a field whose modal cell is white. devShare is reported, not gated — a sparse scene on
 * white legitimately reads 0.026 while carrying 29 distinct colours at range 90 (measured).
 */
export const marksOnWhite = (s) => standingScene(s) && s.modal.every((v) => v >= 170);

/**
 * Why an unmet wait must end now, or null to keep waiting. The frame budget alone is not a bound: a loaded runner
 * presents about one frame in 2 s, so 2400 frames outlasts the suite watchdog — `deadlineMs` caps the wall clock.
 */
export function waitVerdict({ frames, elapsedMs, stalledMs }, { frameBudget, deadlineMs, stallMs }) {
  if (stalledMs > stallMs) return 'the presented count stopped advancing (hang)';
  if (frames >= frameBudget) return `the ${frameBudget}-frame budget is spent`;
  if (elapsedMs >= deadlineMs) return `the ${deadlineMs / 1000} s deadline passed`;
  return null;
}
