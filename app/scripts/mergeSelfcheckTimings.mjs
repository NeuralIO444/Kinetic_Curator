// mergeSelfcheckTimings.mjs — fold CI shard timings into selfcheck.timings.json (#2889).
// Usage: node scripts/mergeSelfcheckTimings.mjs shard1.json shard2.json ...
// Each input is a runner SELFCHECK_TIMINGS_OUT file ({ seconds: { cmd: s } }). Measured values replace the old
// ones; commands no longer in the manifest are dropped so the file never carries dead rows.
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseManifest } from './runSelfcheck.mjs';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(APP, 'selfcheck.timings.json');
const listed = new Set(parseManifest(readFileSync(join(APP, 'selfcheck.manifest'), 'utf8')));
let old = {};
try {
  old = JSON.parse(readFileSync(OUT, 'utf8')).seconds || {};
} catch {
  old = {};
}
const merged = { ...old };
for (const f of process.argv.slice(2)) Object.assign(merged, JSON.parse(readFileSync(f, 'utf8')).seconds || {});
const seconds = Object.fromEntries(
  Object.entries(merged)
    .filter(([c, s]) => listed.has(c) && typeof s === 'number' && Number.isFinite(s))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
);
const note =
  'seconds per manifest command (#2889), measured in CI; balances SELFCHECK_SHARD. Refresh: node scripts/mergeSelfcheckTimings.mjs <selfcheck-timings artifacts>.';
writeFileSync(OUT, JSON.stringify({ _note: note, seconds }, null, 1) + '\n');
console.log(`selfcheck.timings.json: ${Object.keys(seconds).length} commands`);
