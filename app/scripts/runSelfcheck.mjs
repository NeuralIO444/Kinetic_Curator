// runSelfcheck.mjs — run the selfcheck manifest (#620).
//
// Replaces the 95-command `&&` chain that used to live in package.json: every PR
// that added a suite edited that one line, so every pair of PRs conflicted.
// Same semantics as the chain: commands run in file order, one at a time, output
// streams straight through, and the first failure stops the run with that exit code.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..');
// SELFCHECK_MANIFEST overrides the path (used only by runSelfcheck.selfcheck.mjs).
const MANIFEST = process.env.SELFCHECK_MANIFEST || join(APP, 'selfcheck.manifest');
// #2889 — sharding for CI. SELFCHECK_SHARD="k/N" (1-based) runs only shard k of N; unset = the whole manifest,
// exactly as before. SELFCHECK_TIMINGS (default selfcheck.timings.json) holds measured seconds per command and
// balances the shards; SELFCHECK_TIMINGS_OUT writes this run's measured seconds as JSON (CI uploads it).
const TIMINGS = process.env.SELFCHECK_TIMINGS || join(APP, 'selfcheck.timings.json');

/** *.selfcheck.mjs files that are deliberately NOT chain suites. */
const IGNORED = new Set([]);

/** Parse manifest text -> ['node src/x.selfcheck.mjs', ...]. Pure, exported for the test. */
export function parseManifest(text) {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#'));
}

/** Problems with a parsed manifest (empty = fine). Pure over the disk listing it is given. */
export function manifestProblems(cmds, suitesOnDisk, fileExists) {
  const problems = [];
  const seen = new Set();
  for (const c of cmds) {
    if (!/^node \S+/.test(c)) problems.push(`not a "node <file>" command: ${c}`);
    if (seen.has(c)) problems.push(`duplicate entry: ${c}`);
    seen.add(c);
    const file = c.split(/\s+/)[1];
    if (file && !fileExists(file)) problems.push(`file not found: ${file}`);
  }
  const listed = new Set(cmds.map((c) => c.split(/\s+/)[1]));
  for (const f of suitesOnDisk) {
    if (!listed.has(f) && !IGNORED.has(f)) problems.push(`suite not in the manifest (it would never run): ${f}`);
  }
  return problems;
}

/** Parse "k/N" -> { k, n } (1 <= k <= n), or null when unset. Throws on junk so a typo never silently runs nothing. */
export function parseShard(spec) {
  if (spec === undefined || spec === null || spec === '') return null;
  const m = /^(\d+)\/(\d+)$/.exec(String(spec).trim());
  const k = m ? Number(m[1]) : NaN;
  const n = m ? Number(m[2]) : NaN;
  if (!m || n < 1 || k < 1 || k > n)
    throw new Error(`SELFCHECK_SHARD must be "k/N" with 1 <= k <= N, got ${JSON.stringify(spec)}`);
  return { k, n };
}

/**
 * The commands shard k of n runs, in manifest order. Pure and deterministic: every command lands in exactly one
 * shard. With measured weights (seconds per command) it is longest-first greedy onto the lightest shard (ties to the
 * lowest shard, then manifest order); a command with no measurement weighs the median of the known ones when at least
 * half are measured, else 1 s — so with no timings at all it degrades to an even split.
 */
export function shardCommands(cmds, k, n, weights = {}) {
  if (n === 1) return cmds.slice();
  const known = cmds.map((c) => weights[c]).filter((w) => typeof w === 'number' && Number.isFinite(w) && w >= 0);
  known.sort((a, b) => a - b);
  // A partial file (a seed, or a new suite) must not make every unmeasured suite weigh like the heavy ones it lists.
  const dflt = known.length * 2 >= cmds.length ? known[Math.floor(known.length / 2)] : 1;
  const w = (c) =>
    typeof weights[c] === 'number' && Number.isFinite(weights[c]) && weights[c] >= 0 ? weights[c] : dflt;
  const order = cmds.map((c, i) => i).sort((a, b) => w(cmds[b]) - w(cmds[a]) || a - b);
  const load = new Array(n).fill(0);
  const owner = new Array(cmds.length);
  for (const i of order) {
    let best = 0;
    for (let s = 1; s < n; s++) if (load[s] < load[best]) best = s;
    owner[i] = best;
    load[best] += w(cmds[i]);
  }
  return cmds.filter((c, i) => owner[i] === k - 1);
}

/** Seconds -> ms for SELFCHECK_SUITE_TIMEOUT_S; unset/empty = 0 (no cap). Junk throws rather than silently uncap. */
export function parseSuiteTimeout(spec) {
  if (spec === undefined || spec === null || spec === '') return 0;
  const n = Number(spec);
  if (!Number.isFinite(n) || n <= 0)
    throw new Error(`SELFCHECK_SUITE_TIMEOUT_S must be a positive number of seconds, got ${JSON.stringify(spec)}`);
  return Math.round(n * 1000);
}

function readWeights(file) {
  try {
    const j = JSON.parse(readFileSync(file, 'utf8'));
    return j && typeof j === 'object' && j.seconds && typeof j.seconds === 'object' ? j.seconds : {};
  } catch {
    return {};
  }
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (name.endsWith('.selfcheck.mjs')) out.push(relative(APP, p).split('\\').join('/'));
  }
  return out.sort();
}

function main() {
  const cmds = parseManifest(readFileSync(MANIFEST, 'utf8'));
  const onDisk = process.env.SELFCHECK_MANIFEST ? [] : walk(join(APP, 'src'));
  const problems = manifestProblems(cmds, onDisk, (f) => existsSync(resolve(APP, f)));
  if (problems.length) {
    console.error(`selfcheck.manifest: ${problems.length} problem(s)\n  ` + problems.join('\n  '));
    process.exit(2);
  }
  const shard = parseShard(process.env.SELFCHECK_SHARD);
  const run = shard ? shardCommands(cmds, shard.k, shard.n, readWeights(TIMINGS)) : cmds;
  if (shard) console.log(`[selfcheck] shard ${shard.k}/${shard.n}: ${run.length} of ${cmds.length} suites`);
  const env = { ...process.env, NODE_OPTIONS: '--max-old-space-size=4096' };
  // #2889 — a per-suite wall cap, a HANG detector, not a pace bet: set it far above the slowest suite. Playwright's
  // page.evaluate has no deadline, so a wedged renderer blocked stillBakeWait for the 6-h job limit on #2892's CI; the
  // cap kills the suite and names it instead. Unset (local runs) = no cap.
  const suiteTimeoutMs = parseSuiteTimeout(process.env.SELFCHECK_SUITE_TIMEOUT_S);
  const seconds = {};
  const report = () => {
    const top = Object.entries(seconds)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15);
    console.log(
      `\n[selfcheck] slowest suites:\n` + top.map(([c, t]) => `  ${t.toFixed(1).padStart(7)}s  ${c}`).join('\n'),
    );
    if (process.env.SELFCHECK_TIMINGS_OUT)
      writeFileSync(process.env.SELFCHECK_TIMINGS_OUT, JSON.stringify({ seconds }, null, 1) + '\n');
  };
  for (const c of run) {
    const [, ...args] = c.split(/\s+/);
    const t0 = performance.now();
    const r = spawnSync(process.execPath, args, {
      cwd: APP,
      env,
      stdio: 'inherit',
      ...(suiteTimeoutMs ? { timeout: suiteTimeoutMs, killSignal: 'SIGKILL' } : {}),
    });
    seconds[c] = Math.round((performance.now() - t0) / 100) / 10;
    console.log(`[selfcheck] ${seconds[c].toFixed(1)}s ${c}`);
    const timedOut = !!(r.error && r.error.code === 'ETIMEDOUT');
    if (r.status !== 0 || timedOut) {
      report();
      const why = timedOut
        ? `hung: killed after the ${suiteTimeoutMs / 1000} s per-suite cap (SELFCHECK_SUITE_TIMEOUT_S)`
        : r.signal
          ? `signal ${r.signal}`
          : `exit ${r.status}`;
      console.error(`\nselfcheck FAILED: ${c} (${why})`);
      process.exit(r.status || 1);
    }
  }
  report();
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
