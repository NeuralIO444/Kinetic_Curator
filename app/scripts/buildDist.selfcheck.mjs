// buildDist.selfcheck.mjs — #2911: the browser suites' build is bounded, retried once, and named when it fails.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDist, BUILD_TIMEOUT_MS, BUILD_ATTEMPTS } from './buildDist.mjs';
import { startupChunks, startupLine } from './startupSize.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const stuck = () => Object.assign(new Error('spawnSync node ETIMEDOUT'), { code: 'ETIMEDOUT', signal: 'SIGKILL' });
const quiet = [];
const log = (l) => quiet.push(l);

ok('the bounds: 3 min, two attempts', () => {
  assert.equal(BUILD_TIMEOUT_MS, 180000);
  assert.equal(BUILD_ATTEMPTS, 2);
});
ok('a healthy build runs vite once, bounded, killed hard on the deadline', () => {
  const calls = [];
  const r = buildDist(APP, { run: (cmd, args, opts) => calls.push({ cmd, args, opts }), log });
  assert.deepEqual(r, { attempts: 1 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].cmd, process.execPath);
  assert.deepEqual(calls[0].args, [path.join(APP, 'node_modules', 'vite', 'bin', 'vite.js'), 'build']);
  assert.equal(calls[0].opts.timeout, BUILD_TIMEOUT_MS);
  assert.equal(calls[0].opts.killSignal, 'SIGKILL');
  assert.equal(calls[0].opts.cwd, APP);
});
ok('one stuck build is retried, and the retry builds', () => {
  let k = 0;
  const r = buildDist(APP, {
    run: () => {
      if (k++ === 0) throw stuck();
    },
    log,
  });
  assert.deepEqual(r, { attempts: 2 });
  assert.match(quiet.at(-1), /attempt 1\/2: stuck past 180 s \(killed\)/);
});
ok('stuck on every attempt: it throws by name, never hangs', () => {
  assert.throws(
    () =>
      buildDist(APP, {
        run: () => {
          throw stuck();
        },
        log,
      }),
    /\[buildDist\] vite build stuck past 180 s on all 2 attempts/,
  );
});
ok('a failing build (a compile error) is named with its stderr tail', () => {
  assert.throws(
    () =>
      buildDist(APP, {
        run: () => {
          throw Object.assign(new Error('Command failed'), { status: 1, stderr: Buffer.from('error during build: X') });
        },
        log,
      }),
    /vite build failed on all 2 attempts[\s\S]*error during build: X/,
  );
});
ok('vite is where the helper looks, and `npm run build` is that same vite build', () => {
  const pkg = JSON.parse(readFileSync(path.join(APP, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts.build, 'vite build', 'the helper builds what npm run build builds');
  assert.ok(readFileSync(path.join(APP, 'node_modules', 'vite', 'bin', 'vite.js'), 'utf8').length > 0);
});
ok('no browser suite builds unbounded: every suite that builds goes through buildDist', () => {
  const manifest = readFileSync(path.join(APP, 'selfcheck.manifest'), 'utf8');
  const files = [...manifest.matchAll(/^node (\S+\.selfcheck\.mjs)/gm)].map((m) => m[1]);
  const raw = [];
  const through = [];
  for (const f of files) {
    const src = readFileSync(path.join(APP, f), 'utf8');
    if (/execFileSync\(\s*'npm',\s*\[\s*'run',\s*'build'\s*\]/.test(src)) raw.push(f);
    if (/buildDist\(APP\)/.test(src)) through.push(f);
  }
  assert.deepEqual(raw, [], `unbounded builds: ${raw.join(', ')}`);
  assert.ok(through.length >= 9, `${through.length} suites build through buildDist`);
});
ok('the startup line counts the entry and its static imports, not the lazy chunks (#2941)', () => {
  const chunk = (name, bytes, imports, rest = {}) => ({
    type: 'chunk',
    name,
    code: 'x'.repeat(bytes),
    imports,
    ...rest,
  });
  const bundle = {
    'index.js': chunk('index', 4000, ['art.js', 'store.js'], { isEntry: true, dynamicImports: ['lab.js'] }),
    'art.js': chunk('art', 9000, ['base.js']),
    'store.js': chunk('store', 2000, ['base.js']), // base is shared: counted once
    'base.js': chunk('base', 1000, ['index.js']), // a cycle ends
    'lab.js': chunk('lab', 50000, ['base.js']),
    'index.css': { type: 'asset', source: '' },
  };
  assert.deepEqual(startupChunks(bundle).sort(), ['art.js', 'base.js', 'index.js', 'store.js']);
  assert.match(
    startupLine(bundle),
    /^startup JS: 16 kB \(\d+ kB gzip\) in 4 chunks; largest: art 9 kB, index 4 kB, store 2 kB$/,
  );
});
console.log(`buildDist.selfcheck: ok (${n} checks)`);
