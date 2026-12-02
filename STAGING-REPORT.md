# STAGING REPORT — #2461 slice 4: the manifest (generated from the registry) + the one contract format (#2444)

Branch `feat/2461-s4-manifest`, based on origin/main `101c8712`. The parent issues (2461) and (2444) stay open — this is slice 4 of the persona-interface program, and it makes the persona surface the Astryx contract law's first full citizen. Description only: the manifest grants nothing, wires no acting, changes no behaviour anywhere. No MCP server (that is slice 5).

Note: this file replaces the previous slice's staging report (#2362 slice 1), which was still tracked at the repo root on main — the same replacement the last slice made, flagged here so the reviewer sees it is deliberate.

## Survey (against this tree, current main)

- The slice-3 registry (`app/src/personas/surfaceRegistry.mjs`, PR #2471) holds: `PERSONA_SURFACE` — Tier 1 trio entries (davis/lois/queen) with reads, verbs, channels, limits, every entry carrying a `source` pointer (module + export) to the real code; `HEAD_CONSUMPTION` (6 entries) + `HEAD_EARN_IN`; `SURFACE_TIERS` (tiers as a shape). Limits are IMPORTED from the enforcing modules (mindContract, mindConduct, audioRoutes, tasteHead…), never copied.
- Gap to the contract minimum, and how it closed: the registry had **no tier roster** — SURFACE_TIERS names tiers but not who sits at Tier 2/3, and the contract (Q3) requires every persona in the manifest from day one, tier-marked. Closed additively: `SURFACE_ROSTER` + `validateSurfaceRoster()` + `SURFACE_ROSTER_PROBLEMS` in surfaceRegistry.mjs. Tier 1 is derived from PERSONA_SURFACE (cannot diverge); Tier 2 = governor/taste/reas (all kc-persona/1 records); Tier 3 = curator/kinetic (no persona record exists for either — verified against registry.mjs's 18 records — so they are documented with null kind/callsign/record, nothing invented). PERSONA_SURFACE itself is unchanged: Tier 2/3 still ship no surface entries.
- The personas' actual channels, verified on this tree: replies are validated by `curator/mindContract.js validateReply` (davis: propose {assetId} | null + optional route/state/line; lois: critique {target ≤40 chars, |delta| ≤ 0.25} | null; queen: mood enum + optional lean {wetness, evolve} 0..1; face states canonical-or-invented, line ≤ MAX_LINE 140, decay ≤ MAX_DECAY_BARS 64 bars) and `curator/mindConduct.js validateRouteOp` (ops add/remove/retarget/depth/spectrum). Decisions publish on the `mind:decision` bus event; landed adjustments are readable in the take's persona action record (#2362 slice 1, lois/davis only — the Queen has none, she never acts on the stage).
- Precedent followed for the generated artifact: `src/engine/kernel/version.manifest.json` — a committed generated file pinned by a selfcheck that recomputes and compares.

## The format (defined once, here)

`kc-surface-contract/1` — defined in `app/src/personas/personaManifest.mjs`. A manifest states:

- `format` — the format version (`kc-surface-contract/1`).
- `surface` — `{ id, version, registry, headRegistry, descriptionOnly, effect }`; the surface's own version is its registry schema (`kc-persona-surface/1` for this citizen).
- `tiers` — each tier's served flag + roster.
- `earnIn` — the head earn-in law, stated once (this surface's judgment layer).
- `surfaces[]` — one entry per roster persona, in roster order. A served entry states:
  - **Discover** — `capabilities` (read ids), `commands` (verb ids), `subSurfaces` (the heads registry), `channels` (bus/model channels with source pointers).
  - **Query** — one entry per registry read: `{ id, source, note, output }` with a typed output schema.
  - **Act** — one entry per registry verb: `{ id, source, note, invocation, input, output, failureModes }`. `invocation` is `reply` for verbs a persona invokes through its reply, `standing` for standing rules (LOIS's brake, the Queen's sway) — stated honestly instead of inventing a call shape. Schemas are JSON-Schema-shaped; every enum/bound is taken from the registry limits at generation time, never re-typed (the selfcheck pins this).
  - **Verify** — readback sufficient to confirm a result: the `mind:decision` publication, plus per-persona readbacks (show-block re-read + the take's action record for Davis; grudges re-read + action record for LOIS; the deniable-channel head re-read for the Queen — her only readback, stated as such).
  - `limits` (the registry's own, verbatim) and `heads` (head consumption as registered, Q6).
- An unserved (Tier 2/3) entry is documentation only: identity from its kc-persona/1 record where one exists, empty Discover/Query/Act/Verify/heads — nothing claimed for a surface that does not exist yet.

## What was built

- `app/src/personas/surfaceRegistry.mjs` — additive: `SURFACE_ROSTER`, `validateSurfaceRoster()`, `SURFACE_ROSTER_PROBLEMS`; header comments updated for slice 4. No existing export changed.
- `app/src/personas/personaManifest.mjs` (new) — the format definition + the generator. Imports ONLY the two registries (pinned by its selfcheck, F3).
- `app/src/personas/personaSurface.manifest.json` (new, generated, 41,557 bytes) — regenerate with `node app/scripts/writePersonaManifest.mjs`; never hand-edit.
- `app/scripts/writePersonaManifest.mjs` (new) — the regeneration entry point.
- `app/src/personas/personaManifest.selfcheck.mjs` (new, 11 checks) — format + versions; **byte-identical drift pin** (committed file vs fresh generation); roster coverage; contract minimum per served surface; schema-vs-limits pins; description-only pins (no grant-shaped key anywhere; unserved tiers empty); head-consumption fidelity. Added to `app/selfcheck.manifest` after the surfaceRegistry line.
- Re-pins (the new law reconciled at full strength, each commented in place):
  - `surfaceRegistry.selfcheck.mjs` — new C2 pins the roster; E1 rewritten: the registry's importers in src must be EXACTLY {surfaceRegistry.selfcheck, personaManifest, personaManifest.selfcheck} — slice 3's "nothing imports it" becomes "nothing live imports it; the tooling exception is an exact set that fails on any widening or narrowing". Suite now 13 checks (was 12).
  - `curator/queenChannel.selfcheck.mjs` + `curator/queenLean.selfcheck.mjs` — the two manifest tooling files join the deniability allowlists on the slice-3 terms (they name her modules as DATA only; the manifest is Matt's local agent/tooling surface, exempt per his 2026-11-25 ruling; never rendered, never saved).

## Verification

- New suite `personaManifest.selfcheck`: **11 checks passed**.
- Affected suites re-run: surfaceRegistry **13**, queenChannel **13**, queenLean **30**, queenDeniability **15** — all pass.
- `npm run lint`: **0 errors** (11 warnings, all pre-existing, none in touched files).
- `npm run format:check`: **clean** (the generated JSON is prettier-stable as generated).
- Full selfcheck sweep (continue-on-error manifest loop, 885 suites): **882 pass, 3 fail** — all 3 failures A/B-proven against a detached clean-main worktree at the branch's base (`101c8712`), where each fails identically, so none is this slice's: `swarmWasm` (same AssertionError: checked-in kernel wasm does not reproduce bit-for-bit in this sandbox), `accum` (SIGABRT, exit 134, same native crash), `rollSafety` (same Playwright "Target crashed"). This is the same trio the #2362 slice-1 sweep recorded on its base. (The sweep shell was OOM-killed by the VM at teardown after printing its final tally; the per-suite tally log survived.)
- Build: not a behaviour change — nothing in the live instrument imports the generator or the registry (pinned), so no build/runtime surface moves. (`npm run build` not part of this slice's claims.)

## Honest gaps

- The Act schemas for the standing verbs (brake, judge-deal, poem-revision-request, sway) are typed at the level the code pins — object inputs/outputs with stated descriptions — because those paths carry no single validated message shape the way the reply verbs do. Field-level schemas for them would be invention; the reply verbs (propose-asset, route-edit, critique, mood-reply) carry full field schemas from the validators themselves.
- Tier 3's curator/kinetic hold no persona record and no channels in the code today; the manifest documents their tier and nothing else, per Q3. Their verbs-as-tools shape is their own side-quest slice, only when ordered.
- The whole-instrument migration (#2444 ruling 2: every other surface onto this format, inventory first) is NOT in this slice — this slice defines the format and lands its first full citizen, as charged.

## Coordinator QA-loop addendum (2026-12-02)

- QA Review verdict: CLEAN, 3 notes. Note 1 fixed by the coordinator: `critiqueDeltaMax` in the surface registry was a re-typed literal (0.25), the one exception to this report's "imported, never copied" claim. `mindContract.js` now exports `MAX_CRITIQUE_DELTA` and enforces it; the registry imports it. The registry suite's B2 pin — which existed precisely because the value was literal-only — was re-pinned at full strength to the new shape (exported constant, enforced, registry value identical to it), and its header comment updated. Verified after the fix: surfaceRegistry 13/13, personaManifest 11/11 (the generated manifest is byte-unchanged — the value never moved, only its source), mind 16/16, mindConduct 31/31, prettier clean on all touched files.
- Notes 2 (no dedicated exact-set pin on the generator's own importers) and 3 (one failure-mode phrase partially traced) accepted as notes: the claim they touch is true on this tree and protected by review plus the Queen allowlist suites.
- Coordinator's firsthand runs on the pre-fix head matched the builder's: personaManifest 11/11, surfaceRegistry 13/13, lint 0 errors, format:check clean.
