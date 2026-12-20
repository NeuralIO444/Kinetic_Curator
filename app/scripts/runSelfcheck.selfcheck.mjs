// runSelfcheck.selfcheck.mjs — the manifest runner keeps the old `&&` chain's semantics (#620).
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseManifest, manifestProblems, parseShard, shardCommands, parseSuiteTimeout } from './runSelfcheck.mjs';

const APP = join(dirname(fileURLToPath(import.meta.url)), '..');

// parsing: comments/blank lines ignored, order kept
assert.deepStrictEqual(parseManifest('# c\n\nnode a.mjs\n  node b.mjs  \n#x\n'), ['node a.mjs', 'node b.mjs']);

// problems: duplicate, non-node command, missing file, and an unlisted suite on disk
const exists = (f) => f !== 'gone.mjs';
assert.deepStrictEqual(manifestProblems(['node a.selfcheck.mjs'], ['a.selfcheck.mjs'], exists), []);
assert.match(manifestProblems(['node a.mjs', 'node a.mjs'], [], exists).join('|'), /duplicate/);
assert.match(manifestProblems(['python x.py'], [], exists).join('|'), /not a "node/);
assert.match(manifestProblems(['node gone.mjs'], [], exists).join('|'), /file not found: gone\.mjs/);
assert.match(
  manifestProblems(['node a.mjs'], ['a.mjs', 'orphan.selfcheck.mjs'], exists).join('|'),
  /suite not in the manifest.*orphan\.selfcheck\.mjs/,
);

// the REAL manifest is clean (every suite on disk listed once, all files exist) — the runner
// re-checks this on every run; asserting it here makes a bad manifest fail with a clear name.
const real = parseManifest(readFileSync(join(APP, 'selfcheck.manifest'), 'utf8'));
assert.ok(real.length >= 90, `manifest has ${real.length} entries`);

// stop-on-first-failure, with the failing command's exit code and its output streamed through
{
  const dir = mkdtempSync(join(tmpdir(), 'scm-'));
  writeFileSync(join(dir, 'a.mjs'), 'console.log("A ran");\n');
  writeFileSync(join(dir, 'b.mjs'), 'console.log("B ran"); process.exit(7);\n');
  writeFileSync(join(dir, 'c.mjs'), 'console.log("C ran");\n');
  const manifest = join(dir, 'm');
  const run = (lines) => {
    writeFileSync(manifest, lines.join('\n') + '\n');
    return spawnSync(process.execPath, [join(APP, 'scripts/runSelfcheck.mjs')], {
      // #2889: the nested runner must see the whole test manifest — a CI shard's own SELFCHECK_SHARD would split it
      env: {
        ...process.env,
        SELFCHECK_MANIFEST: manifest,
        SELFCHECK_SHARD: '',
        SELFCHECK_TIMINGS_OUT: '',
        SELFCHECK_SUITE_TIMEOUT_S: '',
      },
      cwd: APP,
      encoding: 'utf8',
    });
  };
  const bad = run([`node ${join(dir, 'a.mjs')}`, `node ${join(dir, 'b.mjs')}`, `node ${join(dir, 'c.mjs')}`]);
  assert.strictEqual(bad.status, 7, 'exit code of the failing suite is propagated');
  assert.match(bad.stdout, /A ran/);
  assert.match(bad.stdout, /B ran/);
  assert.doesNotMatch(bad.stdout, /C ran/, 'nothing after the first failure runs');
  assert.match(bad.stderr, /selfcheck FAILED: node .*b\.mjs/);
  const good = run([`node ${join(dir, 'a.mjs')}`, `node ${join(dir, 'c.mjs')}`]);
  assert.strictEqual(good.status, 0);
  assert.match(good.stdout, /A ran[\s\S]*C ran/, 'file order is execution order');
  // #2889 per-suite hang cap: a suite that never exits is killed and NAMED, and nothing after it runs
  writeFileSync(join(dir, 'h.mjs'), 'console.log("H ran"); setInterval(() => {}, 1000);\n');
  writeFileSync(manifest, [`node ${join(dir, 'h.mjs')}`, `node ${join(dir, 'c.mjs')}`].join('\n') + '\n');
  const t0 = Date.now();
  const hung = spawnSync(process.execPath, [join(APP, 'scripts/runSelfcheck.mjs')], {
    env: {
      ...process.env,
      SELFCHECK_MANIFEST: manifest,
      SELFCHECK_SHARD: '',
      SELFCHECK_TIMINGS_OUT: '',
      SELFCHECK_SUITE_TIMEOUT_S: '1.5',
    },
    cwd: APP,
    encoding: 'utf8',
    timeout: 60000,
  });
  assert.notStrictEqual(hung.status, 0, 'a hung suite fails the run');
  assert.ok(Date.now() - t0 < 30000, 'the cap fires, not the outer guard');
  assert.match(hung.stdout, /H ran/);
  assert.doesNotMatch(hung.stdout, /C ran/, 'nothing after the hung suite runs');
  assert.match(hung.stderr, /selfcheck FAILED: node .*h\.mjs \(hung: killed after the 1\.5 s per-suite cap/);
  assert.strictEqual(parseSuiteTimeout(undefined), 0);
  assert.strictEqual(parseSuiteTimeout(''), 0);
  assert.strictEqual(parseSuiteTimeout('3600'), 3600000);
  for (const junk of ['0', '-5', 'x']) assert.throws(() => parseSuiteTimeout(junk), /SELFCHECK_SUITE_TIMEOUT_S/);
}

// #2889 sharding: every command lands in exactly one shard, order kept, unset = everything
{
  assert.strictEqual(parseShard(undefined), null);
  assert.strictEqual(parseShard(''), null);
  assert.deepStrictEqual(parseShard('2/4'), { k: 2, n: 4 });
  for (const bad of ['0/4', '5/4', '1/0', 'x', '1-4']) assert.throws(() => parseShard(bad), /SELFCHECK_SHARD/);
  const cmds = Array.from({ length: 23 }, (_, i) => `node s${i}.mjs`);
  const weights = { 'node s3.mjs': 900, 'node s4.mjs': 800, 'node s5.mjs': 10 };
  for (const w of [{}, weights]) {
    const parts = [1, 2, 3, 4].map((k) => shardCommands(cmds, k, 4, w));
    assert.deepStrictEqual(parts.flat().sort(), cmds.slice().sort(), 'a partition: no suite lost or doubled');
    for (const p of parts)
      assert.deepStrictEqual(
        p,
        cmds.filter((c) => p.includes(c)),
        'manifest order kept',
      );
    assert.deepStrictEqual(
      parts,
      [1, 2, 3, 4].map((k) => shardCommands(cmds, k, 4, w)),
      'deterministic',
    );
  }
  const heavy = [1, 2, 3, 4].map((k) => shardCommands(cmds, k, 4, weights));
  assert.ok(!heavy.some((p) => p.includes('node s3.mjs') && p.includes('node s4.mjs')), 'the two heavy suites split');
  assert.deepStrictEqual(shardCommands(cmds, 1, 1, weights), cmds);
  const real4 = [1, 2, 3, 4].map((k) => shardCommands(real, k, 4));
  assert.strictEqual(real4.flat().length, real.length, 'the real manifest partitions completely');
}

console.log('runSelfcheck.selfcheck: OK');
