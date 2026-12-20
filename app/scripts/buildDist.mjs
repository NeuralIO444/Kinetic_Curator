// buildDist.mjs — #2911: the browser selfchecks' build, bounded.
//
// Nine browser suites built the app with `execFileSync('npm', ['run', 'build'])` and no deadline. On #2923's CI a build
// never returned: stillBakeWait printed its source pins and then sat 57 min, silent, until the job was cancelled (the
// same silent start the bgWhiteScene hangs had). A healthy `vite build` takes seconds (2 s local), so a build still
// running after BUILD_TIMEOUT_MS is stuck, not slow. buildDist runs vite directly (so the timeout kills the process
// doing the work, not an npm wrapper), retries ONCE after a stuck or failed build, and then throws by name.
import { execFileSync } from 'node:child_process';
import path from 'node:path';

export const BUILD_TIMEOUT_MS = 3 * 60 * 1000;
export const BUILD_ATTEMPTS = 2;

/**
 * Build `app/dist` (the same `vite build` as `npm run build`). `run` is the process seam (tests inject a stub).
 * @returns {{ attempts: number }} the attempt that built
 */
export function buildDist(
  appDir,
  { timeoutMs = BUILD_TIMEOUT_MS, attempts = BUILD_ATTEMPTS, run = execFileSync, log = console.error } = {},
) {
  const vite = path.join(appDir, 'node_modules', 'vite', 'bin', 'vite.js');
  let last = null;
  for (let a = 1; a <= attempts; a++) {
    try {
      run(process.execPath, [vite, 'build'], { cwd: appDir, stdio: 'pipe', timeout: timeoutMs, killSignal: 'SIGKILL' });
      return { attempts: a };
    } catch (e) {
      last = e;
      const stuck = e && (e.code === 'ETIMEDOUT' || e.signal === 'SIGKILL');
      log(
        `[buildDist] attempt ${a}/${attempts}: ${stuck ? `stuck past ${timeoutMs / 1000} s (killed)` : `failed (${e && e.status != null ? `exit ${e.status}` : e && e.message})`}`,
      );
    }
  }
  const why =
    last && (last.code === 'ETIMEDOUT' || last.signal === 'SIGKILL') ? `stuck past ${timeoutMs / 1000} s` : 'failed';
  const tail = last && last.stderr ? String(last.stderr).slice(-600) : '';
  throw new Error(
    `[buildDist] vite build ${why} on all ${attempts} attempts (hang or build error)${tail ? `\n${tail}` : ''}`,
  );
}
