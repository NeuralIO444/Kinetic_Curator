# Staging report — the kc-rebuild/1 record (issue 2617, phase 1)

Branch: `ember/2617-rebuild-record` · Base: `origin/main` ecb0cdba · Date: 2026-12-09

## Verdict: phase 1 is already on main — nothing to build

The brief asked for the `kc-rebuild/1` record kind end to end (record module,
contract group, generated artifacts, round-trip selfcheck). The premise check
found every piece of that already shipped, through the phased slices the spec
(`docs/design/rebuild-spec.md` §5) spun out of the epic after Matt's ruling of
2026-11-30. Rebuilding it would duplicate shipped work, so this branch carries
only this report and the verification below.

## What is already there (all probed on this tree, at ecb0cdba)

- **Record module** — `app/src/engine/rebuild.js`: `REBUILD_KIND = 'kc-rebuild/1'`,
  the `sanitizeRebuild` door, the kit renderer, and the full 10-kind kit
  (dot, ring, oval, ovalRing, block, frame, bar, tri + petal/arc from B2,
  #2631; dash on ring/arc from B2b, #2647; hardening #2652). Shipped as B0,
  #2629 (closed).
- **Contract group** — family `kc-rebuild` sits in `RECORD_GROUPS`
  (`stage-records`) in `app/scripts/kcRecordContracts.mjs`; the record-index
  entry names the defining module, the validator export and four selfchecks.
- **Generated artifacts** — `kcRecordContracts.manifest.json`,
  `kcRecordIndex.manifest.json` and `kcContractPin.manifest.json` all contain
  the kc-rebuild/1 entries and re-generate byte-identically (their selfchecks
  pin them to a fresh generation).
- **Committed records** — 155 `kc-rebuild/1` records under
  `app/src/data/rebuilds/` (155 of 158 complex marks at the 0.90 IoU gate),
  baked by `app/scripts/bakeRebuilds.mjs` (B3, PR #2679).
- **Round-trip proof** — `app/src/data/rebuilds/rebuilds.selfcheck.mjs` §2 runs
  every committed record through JSON parse → `sanitizeRebuild` → deep-equal
  untouched; the committed records exercise all 10 kinds plus dash patterns.
  A synthetic full-kit probe (one record, all 10 kinds, dash on ring and arc,
  opacity, literal ink, iou) is likewise a fixed point of
  JSON.stringify → parse → `sanitizeRebuild`. `rebuild.selfcheck.mjs` §2 pins
  the same pass-through for a constructed record.

The epic's later phases are also on main: decomposer (B1, #2630, closed),
kit additions (B2, #2631, closed), break-up reading rebuild pieces (B4,
#2633, closed; `liveResolve.rebuildBreakup.selfcheck` green).

## Verification run in this worktree (unmodified main + this report)

- `rebuild.selfcheck` 32 checks OK · `rebuildKit` 36 OK · `rebuildPieces` 8 OK
- `rebuilds.selfcheck` OK — 155 records · `bakeRebuilds.selfcheck` OK — 155/158
- `liveResolve.rebuildBreakup.selfcheck` 5 checks OK
- `kcRecordContracts` / `kcRecordIndex` (13) / `kcContractPin` selfchecks OK, byte-pinned
- `npm run lint` — 0 errors (11 pre-existing warnings) · `npm run format:check` — clean
- `npm run build` — green
- Full sweep (`npm run selfcheck`) halts at manifest line 102,
  `swarmWasm.selfcheck` — the known sandbox-environmental failure, hit on an
  unmodified main tree (this branch changes no code), so the A/B is the tree
  itself. Every rebuild and contract suite passes individually, including the
  ones the runner never reached.

## Remainders (not phase-1 build work)

- #2632 (B3) is still open although its bake landed via PR #2679 — an
  administrative close-out, a coordinator call, not new code.
- The epic #2617 itself stays open until Matt closes it; its named follow-ups
  (petal/arc, dashes, the bake, the break-up) have all landed.
