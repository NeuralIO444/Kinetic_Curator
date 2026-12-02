# STAGING REPORT — #2444 inventory: the contract surface inventory

Branch `docs/2444-surface-inventory`, based on origin/main `101c8712`. The parent issue (2444) stays open — this is the inventory its ruling 2 requires, built in parallel with the persona-interface program (2461) slice 4 per Matt's 2026-12-02 order (builder 2 on the inventory only). Survey + docs only: no code, no behaviour change, no selfcheck changes.

Note: this file replaces the previous slice's staging report (#2362 slice 1), which was still tracked at the repo root on main.

## What was built

`docs/design/contract-surface-inventory.md` — every operator/agent-facing surface in the repo, surveyed against this tree, each with: where it lives, its current machine-readable form, its gap to the #2444 spec's contract minimum (Discover / Query / Act / Verify + format version + surface version), and a migration note with rough size and risk. The persona surface is inventoried but marked FIRST / IN FLIGHT — its manifest is the parallel slice-4 build's work, not planned here. The doc closes with a committed migration order (11 steps: 10 surface steps + the full-instrument CI pin as the definition of done).

## Survey method

Read whole before writing: issue #2444 (body + all comments, incl. the 2026-11-29 spec session and the 2026-12-02 build order), the spec (`astryx-contract-law-spec-2026-11-29.md`, four rulings, complete), issue #2461's comments (Q1–Q7 rulings + slice plan), `docs/AGENT_SOP.md`, repo `AGENTS.md`. Tree survey: full directory walks of `app/`, `app/src/*`, `studio/`, `scripts/`, `src-tauri/src`, `rust/`, `docs/`; a repo-wide census of `kc-*/<version>` schema strings; the Tauri `generate_handler!` list; the `window.__KC_*` hook census; both package.json script sets. The parallel slice-4 worktree was not read or touched.

## Headline findings

- 20 inventory entries (§1.1–§9). Two surfaces are already near the contract minimum: the agent UI registry/bridge (`window.__KC_UI__`, generated from one registry with readback-around-act) and the studio render manifest v2 (verify-by-replay).
- The `kc-*` family carries 30+ schema names under one convention but has no index — discovery is by grep. That index is the family's main gap and step 5 of the migration order.
- The take contract (`.kcperf`) is the only surface whose Verify already exists as a standalone CLI (`verify:take --json`).
- 27 Tauri commands across 8 families have serde types in Rust but no published schema.
- 21 `window.__KC_*` hooks are unindexed; the inventory recommends describing them as *unpinned* so the contract doesn't freeze test switches.
- Borderline calls, argued in the doc: MIDI surface and DLC preset packs included; the 14 `apply-*.sh` one-shot patch scripts marked legacy/excluded (fossils, not surfaces — stated explicitly rather than silently omitted); the governor flagged as dual-faced (persona program vs instrument system) so it isn't double-counted.

## Honest gaps

- Panel count (28) counts components in `app/src/panels/`; WetLab strips and `panels/build|davis|directors` subdirectories are grouped, not enumerated one by one.
- The `kc-*` census counts schema-name occurrences in source; a small number of names may be fixture-only or historical (e.g. kc-look/9 reads as an era artifact). The migration's generated index (step 5) is where each name gets definitively classified as live vs era.
- MegaMind surface characterization relies on the module set + the #2461 comment evidence (#2489, #2506); the lane's live behaviour was not re-driven for this inventory (docs-only charge).

## Verification

Docs-only per the charge: no lint/selfcheck sweep. `git status` before commit shows exactly two files: the new doc and this report.
