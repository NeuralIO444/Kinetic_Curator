# agent2/2835-repo-root — the repo root to an allow-list (#2835)

**Ruling.** Matt, 2026-12-11:

- root `STAGING-REPORT*.md` and `FIX-REPORT-*.md` → `docs/staging/`;
- `sweep-*.log` deleted and ignored;
- root PNGs and `captures-*`, `stills`, `renders`, `shots-eval`, `surface-proofs` → `docs/captures/` on Git LFS;
- a CI check that keeps the root to an allow-list.

**Change.**

- 5 reports → `docs/staging/`; 6 sweep logs deleted. `*.log` was already ignored; an explicit `/sweep-*.log` line is added.
- 5 root PNGs and 12 capture folders → `docs/captures/` (75 PNG + 15 SVG, 9.1 MB). The PNGs are tracked by LFS (`docs/captures/**/*.png`) and committed as pointers.
- Five code comments that named a root report now name its `docs/staging/` path.
- The archived staging reports keep their dated text, since they describe the worktree as it was.
- `docs/captures-27xx/` (already under `docs/`) is not in the ruling and is untouched.
- New `app/scripts/repoRoot.selfcheck.mjs`: the tracked top-level entries must equal `ROOT_ALLOW` (today's 30). A new entry fails by name with where it belongs: reports → `docs/staging/`, images → `docs/captures/` (LFS), logs → ignored. It also checks that `docs/captures` PNGs carry the LFS filter. Proven by adding a rogue root PNG, which fails by name.
- `kcToolingBelt.manifest.json`, `selfcheckSystem.manifest.json` and the manifests regenerated.

**Proof.** All 16 `app/scripts` selfchecks pass. Lint has 0 errors; prettier is clean (except an untracked local temp file).

**Choices for Matt.** `pr-comment.md` and `file-next-issues.sh` sit at the root and the ruling doesn't name them. They are kept on the allow-list; say if they should move.
