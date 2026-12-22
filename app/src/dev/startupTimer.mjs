// startupTimer.mjs — #2941: how long this launch took, split into the parts the startup plan needs to tell apart. Times are in ms
// from the moment the page was asked for. Written once per launch by main.jsx and CanvasPanel, read by DEV ▸ X-RAY.
//
// The download ends when the browser says the last script arrived. An import cannot stamp that moment: the bundler decides which
// modules run before this one.
import { diagnosticsLog } from '../gl/debug/diagnostics.mjs';

const now = () => (typeof performance === 'undefined' ? 0 : performance.now());

/** When the last script of this page had arrived, or 0 when the browser does not say. */
export const scriptsArrived = (entries = globalThis.performance?.getEntriesByType?.('resource') ?? []) =>
  entries.reduce((last, e) => (/\.m?js(\?|$)/.test(e.name) ? Math.max(last, e.responseEnd || 0) : last), 0);

/** One launch. `shaderTotals` returns { ms, count } of the shader work so far. */
export function createStartupTimer({
  clock = now,
  shaderTotals = () => diagnosticsLog.totals(),
  arrived = scriptsArrived,
} = {}) {
  const marks = {};
  let shaders = null;
  return {
    /** Stamp `name`. Only the first stamp counts: a panel that mounts again later is not a launch. */
    mark(name) {
      if (name in marks) return;
      marks[name] = clock();
      if (name === 'app') marks.code = Math.min(arrived(), marks.app);
      if (name === 'picture') shaders = shaderTotals();
    },
    /** The parts of the launch, in order, or null until the first picture is up. */
    report() {
      const { code, app, stage, stageReady, picture } = marks;
      if ([code, app, stage, stageReady, picture].some((t) => t === undefined)) return null;
      const span = (a, b) => Math.max(0, Math.round(b - a));
      return {
        total: Math.round(picture),
        rows: [
          { label: 'Download the code', ms: Math.round(code) },
          { label: 'Read and run the code', ms: span(code, app) },
          { label: 'Build the panels', ms: span(app, stage) },
          { label: 'Set up the stage', ms: span(stage, stageReady) },
          { label: 'Draw the first picture', ms: span(stageReady, picture) },
        ],
        shaders: { ms: Math.round(shaders.ms), count: shaders.count },
      };
    },
  };
}

export const startupTimer = createStartupTimer();

/** A stage still empty after this long was left empty. Marks added later are the player's, not the launch. */
export const STOP_LOOKING_MS = 60000;

/** Stamp `picture` on the frame after the stage first reports marks. Returns a stop function. */
export function watchFirstPicture(
  nodesOnStage,
  timer = startupTimer,
  raf = requestAnimationFrame,
  cancel = cancelAnimationFrame,
  clock = now,
) {
  const from = clock();
  let id = 0;
  const look = () => {
    if (nodesOnStage() > 0) id = raf(() => timer.mark('picture'));
    else if (clock() - from < STOP_LOOKING_MS) id = raf(look);
  };
  id = raf(look);
  return () => cancel(id);
}
