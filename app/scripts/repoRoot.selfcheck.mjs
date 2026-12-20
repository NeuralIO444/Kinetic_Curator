// repoRoot.selfcheck.mjs — #2835 (Matt, 2026-12-11): the repo root stays to an allow-list.
//
// Staging reports live in docs/staging/ (one file per slice — AGENT_SOP), captures and stills under docs/captures/ on
// Git LFS, sweep logs nowhere (`*.log` is ignored). A new tracked entry at the root fails here by name, with where it
// belongs; adding to the list is a deliberate edit of this file.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const ROOT_ALLOW = Object.freeze([
  '.gitattributes',
  '.github',
  '.gitignore',
  'AGENTS.md',
  'ASSET_CATEGORIES.md',
  'CHANGELOG.md',
  'CLAUDE.md',
  'KineticCuratorSketch',
  'LICENSE',
  'NEXTGEN_SPEC.md',
  'NEXT_ISSUES.md',
  'README.md',
  'app',
  'bodies',
  'dlc',
  'docs',
  'file-next-issues.sh',
  'lois',
  'mlx_artifacts',
  'package-lock.json',
  'package.json',
  'patches',
  'pr-comment.md',
  'run.command',
  'rust',
  'scripts',
  'src-tauri',
  'studio',
  'tools',
  'vercel.json',
]);

const hint = (name) =>
  /^(STAGING|FIX)-REPORT/i.test(name)
    ? 'docs/staging/<branch-slug>.md'
    : /\.(png|jpe?g|gif|webp|mp4|webm)$/i.test(name) || /^(captures|stills|renders|shots|surface)/i.test(name)
      ? 'docs/captures/ (Git LFS)'
      : /\.log$/i.test(name)
        ? 'nowhere — logs are ignored (*.log)'
        : 'the folder it belongs to, or ROOT_ALLOW in app/scripts/repoRoot.selfcheck.mjs';

const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).split('\0').filter(Boolean);
const top = [...new Set(tracked.map((f) => f.split('/')[0]))].sort();
const extra = top.filter((t) => !ROOT_ALLOW.includes(t));
assert.deepEqual(
  extra,
  [],
  `repo root: ${extra.length} entr${extra.length === 1 ? 'y' : 'ies'} not on the allow-list — ${extra
    .map((e) => `${e} → ${hint(e)}`)
    .join('; ')}`,
);
// the captures move: every image under docs/captures is an LFS pointer, never a raw blob
const lfs = execFileSync('git', ['check-attr', 'filter', '--', 'docs/captures/x.png', 'docs/captures/a/b.png'], {
  cwd: ROOT,
  encoding: 'utf8',
});
assert.equal((lfs.match(/filter: lfs/g) || []).length, 2, `docs/captures PNGs must be on Git LFS:\n${lfs}`);
for (const h of ['STAGING-REPORT-9.md', 'shot.png', 'sweep-x.log', 'thing.txt']) assert.ok(hint(h).length > 0);
console.log(`repoRoot.selfcheck: ok (${top.length} root entries, all allowed; docs/captures on LFS)`);
