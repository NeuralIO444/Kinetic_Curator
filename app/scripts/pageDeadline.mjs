// pageDeadline.mjs — #2911: the browser selfchecks' waits are bounded, so a wedged renderer fails by name.
//
// Playwright's page.evaluate has no deadline: a renderer that stops answering leaves the await pending, so a suite's
// own wall-clock checks (which run only between reads) never run and the shard sits until the job's cap — on #2936's CI
// pausedRecallPresent printed its source pins and then nothing for 50 min. Three bounds, one module (bgWhiteScene's
// #2915/#2918 fixes, shared):
//   guardPage(page)        every page.evaluate is raced against a Node-side deadline and rejects by name;
//   boundedClose(...)      the cleanup (page / browser close on a wedged renderer can hang too) is raced the same way;
//   suiteWatchdog(name)    a whole-suite deadline far above a healthy run that prints what the suite was doing and exits.
export const READ_DEADLINE_MS = 120000;
export const CLOSE_DEADLINE_MS = 30000;

/** Race a promise against a Node-side deadline; on expiry reject with a named hang. */
export async function within(promise, ms, what) {
  let timer;
  const dead = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} did not finish within ${ms / 1000} s (hang)`)), ms);
  });
  try {
    return await Promise.race([promise, dead]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The page with a deadline on every evaluate (a Proxy: every other member is the page's own). `label` names the read in
 * the failure; `progress` (optional) is updated with the last read so a watchdog can print it.
 */
export function guardPage(page, { readMs = READ_DEADLINE_MS, label = 'page.evaluate', progress = null } = {}) {
  let k = 0;
  return new Proxy(page, {
    get(target, prop, receiver) {
      if (prop === 'evaluate') {
        return (fn, arg) => {
          const what = `${label} #${++k}`;
          if (progress) progress.lastRead = what;
          return within(target.evaluate(fn, arg), readMs, `renderer unresponsive: ${what}`);
        };
      }
      const v = Reflect.get(target, prop, receiver);
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
}

/** Close what a suite opened, bounded; resolves true when closed, false (and logs) when the close itself hung. */
export async function boundedClose(closers, { ms = CLOSE_DEADLINE_MS, name = 'suite', log = console.error } = {}) {
  try {
    await within(
      (async () => {
        for (const c of closers) await c();
      })(),
      ms,
      `${name}: browser close`,
    );
    return true;
  } catch (e) {
    log(`${e.message} — the renderer is wedged`);
    return false;
  }
}

/** A whole-suite watchdog: past `ms` it prints `progress` and exits 1. Returns the progress record to update. */
export function suiteWatchdog(name, ms, { exit = (c) => process.exit(c), log = console.error } = {}) {
  const progress = { what: 'boot', since: Date.now(), lastRead: null };
  const t = setTimeout(() => {
    log(`${name}: hang — the suite ran past its ${ms / 60000}-min watchdog; exiting`);
    log(
      `${name}: in "${progress.what}" for ${((Date.now() - progress.since) / 1000).toFixed(0)} s; last read ${progress.lastRead}`,
    );
    exit(1);
  }, ms);
  if (typeof t.unref === 'function') t.unref();
  progress.stop = () => clearTimeout(t);
  progress.at = (what) => Object.assign(progress, { what, since: Date.now() });
  return progress;
}
