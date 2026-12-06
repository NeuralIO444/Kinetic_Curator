# STAGING REPORT — #2444 step 11: the full-instrument pin (§10 step 11, closing step)

Scope, from `docs/design/contract-surface-inventory.md` §10, step 11, verbatim: "11. **The full-instrument pin (ruling 4, closing step).** As each step lands, that surface joins the manifest selfcheck; when steps 1–10 are in, the pin covers the instrument and a surface without a contract fails the build. This is not a separate build so much as the migration's definition of done — listed so it is planned, staffed and not left as a convention." And §0, on what a pin is: "every surface's contract is byte-pinned by its own selfcheck, so a change to any surface or its census fails the build until the contract is regenerated and reviewed."

This slice stacks on origin/main (steps 1–9 merged; step 10 is PR #2669, in QA/CI). It was built and verified twice: on this base, where the pin fails on exactly the one absence it exists to catch (step 10's contract, not yet landed), and on a composed scratch tree (step 10's branch + this slice, composed the way publication will compose it), where the pin passes in full. **When this slice merges, the migration is complete and the parent issue (2444) completes with it — the publisher's PR body will carry the closing line.**

## What was built

- `app/scripts/kcContractPin.mjs` — the pin's generator. It reads the inventory doc and the landed contracts and emits the family's completeness contract: one record per surface section the inventory names, each mapped to its contract(s), plus the reverse view (one entry per contract, the sections it covers). Its own surface in the family — the pin is a surface too, and describes itself like one.
- `app/scripts/kcContractPin.manifest.json` — the generated contract (`kc-contract-pin/1`): 22 section records (21 covered, 1 excluded) and 14 contract entries (the family's 13 + this pin).
- `app/scripts/writeKcContractPin.mjs` — the regenerate script, house shape.
- `app/scripts/kcContractPin.selfcheck.mjs` — the pin suite, 21 checks, registered in `app/selfcheck.manifest` after step 10's suite. Registration mechanically regenerated step 2's contract (the suite joins its census: 898 → 899 suites on the composed tree) and step 8's tooling-belt contract (the app-scripts census counts the four new files: 67 → 71 on the composed tree); both regenerated artifacts are committed with the slice, as in every step before it. `.prettierignore` gains the generated manifest, house treatment.

## The shape — a new small suite, not an extension of step 2's (flagged call)

The brief allowed either shape. Extending step 2's selfcheck-system generator was considered and rejected on that surface's own law: its suite pins (check F2) that the generator imports exactly four modules and reads only the one suite list — the selfcheck system describes the selfcheck system. The pin is a different claim — a cross-surface completeness law over the inventory and thirteen contracts — so it is its own small surface in the established slice pattern, and step 2's contract joins the pin's census like every other. The cost is one more contract in the family; the gain is that no existing suite's stated reading rules had to bend.

## The derivation rule (stated in the generator, pinned by the suite)

Nothing about the coverage is asserted; it is derived three ways and the three readings must agree:

1. **Sections** are parsed from the inventory itself: every `### N.M` heading under parts 1–7, plus the part-level headings `## 8.` and `## 9.` — 22 sections. A new heading added to the inventory without a contract fails loudly (negative test B).
2. **Step assignments** are parsed from §10's numbered steps' bold titles only (their `(§…)` references, intersected with the surface set — body-text references and §10 self-references never parse). §1.2 is assigned by §10's own header exception ("for everything except §1.2, in flight") to the persona-interface program. A covered section must be assigned; an assigned section must be covered by the mapping; the generator throws on any disagreement.
3. **The stated mapping** (below) names, per section, the contract file, generator and drift suite. The ids the pin carries are read from the contract files themselves, never restated. As an independent second reading, the suite re-derives each contract's sections from its generator's own header comment and requires agreement with the mapping (the persona generator, whose header predates the inventory's numbering and declares no sections, is the one stated exception — asserted empty, so a future header edit there fails loudly rather than silently corroborating nothing).

The reverse direction is a census, not a list: the suite scans every JSON under `app/` and `studio/` for the one format stamp, and every source file for a suite importing the format constant, and requires both sets to equal the mapped sets plus this pin — an orphan contract (a file in the format that no surface claims) or an unregistered drift suite fails the build (negative test A).

## Coverage — every surface §1.1–§9

| Section | Step | Contract (file) |
| --- | --- | --- |
| §1.1 Agent UI registry and bridge | 1 | `app/src/agentUi/agentUi.manifest.json` |
| §1.2 Persona manifest and surface | persona program (§10 header exception) | `app/src/personas/personaSurface.manifest.json` |
| §1.3 MegaMind / Mind model surface | — | **excluded** (below) |
| §2.1 The selfcheck system itself | 2 | `app/scripts/selfcheckSystem.manifest.json` |
| §2.2 E2E (Playwright) | 8 | `app/scripts/kcToolingBelt.manifest.json` |
| §2.3 The QA harness | 8 | `app/scripts/kcToolingBelt.manifest.json` |
| §3.1 Take contract — `.kcperf` | 3 | `app/src/gl/take.manifest.json` |
| §3.2 Project and recipe file formats | 5 | `app/scripts/kcProjectFormats.manifest.json` |
| §3.3 The `kc-*` record family | 5 | `app/scripts/kcRecordIndex.manifest.json` + `app/scripts/kcRecordContracts.manifest.json` |
| §4.1 Tauri command surface | 6 | `app/scripts/kcTauriLoot.manifest.json` |
| §4.2 Kernel and WASM build manifests | 7 | `app/scripts/kcKernelHosted.manifest.json` |
| §4.3 Hosted build (Vercel static) | 7 | `app/scripts/kcKernelHosted.manifest.json` |
| §5.1 Head artifacts and the training pipeline | 4 | `studio/heads.manifest.json` |
| §5.2 Persona nightly | 4 | `studio/heads.manifest.json` |
| §6.1 Panels-as-units | 9 | `app/scripts/kcPanelsHooks.manifest.json` |
| §6.2 Window hooks (test + debug surface) | 9 | `app/scripts/kcPanelsHooks.manifest.json` |
| §7.1 App scripts | 8 | `app/scripts/kcToolingBelt.manifest.json` |
| §7.2 Root scripts | 8 | `app/scripts/kcToolingBelt.manifest.json` |
| §7.3 Studio CLIs (the Python belt) | 8 | `app/scripts/kcToolingBelt.manifest.json` |
| §7.4 The loot pipeline modules | 6 | `app/scripts/kcTauriLoot.manifest.json` |
| §8 Documentation contracts | 10 | `app/scripts/kcDocsBorderline.manifest.json` |
| §9 Borderline | 10 | `app/scripts/kcDocsBorderline.manifest.json` |

Plus the pin itself (`app/scripts/kcContractPin.manifest.json`, role: pin, covers no section — it covers the family).

## §1.3 stands excluded — on record, not silent (flagged call)

§1.3 (the MegaMind / Mind model surface) is assigned to **no** step in §10's migration order — verified three ways: it appears in no step's bold title, §10's header excepts only §1.2, and no landed contract's generator header declares it (the MegaMind mentions inside landed contracts are content, not coverage — the DEV panel's tab census, the persona program's surface). So the pin carries §1.3 as an explicit exclusion with its reason stated in the contract, and the exclusion is itself pinned: the generator throws if §1.3 ever gains a step assignment while excluded, and the suite fails if the excluded set is anything but this one section today. If a §1.3 contract is ever built, the pin goes red until the mapping is reconciled deliberately — the exclusion cannot quietly become a hole.

## The composed stamp — seventh slice running (flagged call)

This surface's stamp is composed of two constants, not a literal, so — like steps 5-final, 6, 7, 8, 9 and 10 before it — it stands outside step 5a's schema census. The suite additionally pins that neither of this slice's scanned sources matches that census's schema pattern, so the exclusion is verified, not assumed. The recorded follow-up stands (the census learns the composed-pair rule, or the literals get typed, as one deliberate slice); this closing slice covers the composed-stamp surfaces by their composed ids as they stand, per the brief.

## Verification

**On this base (steps 1–9 + this slice)** — the pin working as designed:

- `kcContractPin` standalone: 17 of 21 checks pass; the 4 failures (C3, C4, C5, D1) trace to exactly one cause, stated in their output: step 10's contract (`kcDocsBorderline`) is absent from this base — its file, generator and suite missing, its suite unregistered, its carried id therefore null. Every other check — derivation, header corroboration for all 12 landed contracts, both reverse censuses, byte-identity of all 12 other artifacts — passes.
- All precedent contract suites standalone pass: selfcheckManifest 11 · kcRecordIndex 13 · kcRecordContracts 14 · kcProjectFormats 16 · kcTauriLoot 27 · kcKernelHosted 24 · kcToolingBelt 25 (app-scripts census 67 on this base) · kcPanelsHooks 25 · uiManifest 11 · personaManifest 11 · takeManifest 11 · headManifest 11.
- Lint: 0 errors (11 pre-existing warnings, none in this slice's files). format:check clean. Build succeeds.

**On the composed tree (step 10's branch + this slice)** — the pin in its published shape:

- `kcContractPin` standalone: **21/21 checks pass** — "22 sections (21 covered, 1 excluded), 14 contracts pinned, byte-pinned to a fresh generation."
- Precedent spot-checks on the composed tree pass: kcDocsBorderline 21 · kcToolingBelt 25 (app-scripts census 71) · selfcheckManifest 11 (899 suites) · kcPanelsHooks 25.

**Negative tests (composed tree)** — the pin fails when it should:

- **A — a registration removed.** The `kcTauriLoot` line deleted from `app/selfcheck.manifest`: the suite fails 3 checks (B1 byte-drift — a fresh generation records the suite unregistered; C3 "drift suite not registered in the one list"; C7 collateral — the system and belt artifacts no longer match the changed list). Registration restored: suite passes in full.
- **B — a phantom surface.** A `### 7.5 Phantom surface` heading inserted into the inventory: generation throws `inventory section 7.5 has no stated coverage mapping` and the suite exits 1 — a future surface added to the inventory without a contract fails loudly, by construction. Heading removed: suite passes in full.

**Full sweep (this base):** 894 pass / 4 fail across all 898 suites (continue-on-error manifest loop; two segments — a sandbox runtime restart killed segment 1 at suite 834, resumed from a 6-suite overlap, union complete, overlap agrees; durable records `~/workspace/.sweep-m11/results.txt` + `results2.txt`). The 4 failures are the A/B-proven sandbox-environmental trio (swarmWasm, rollSafety, accum SIGABRT — identical signatures on clean main) plus this slice's own pin, failing in-sweep for the stated §8/§9 reason above. bgWhiteScene and pausedRecallPresent passed in-sweep.

**Coordinator verification after rebase onto step 10's merge (the published tree):** the rebase conflicts were exactly the predicted mechanical ones (`app/selfcheck.manifest` auto-merged with the pin line after step 10's; `STAGING-REPORT.md` took this slice's; `app/.prettierignore` resolved as the union of both slices' entries; the two generated manifests regenerated). On the composed tree: the pin suite passes **21/21** in-manifest as well as standalone; kcDocsBorderline, kcToolingBelt (71 app scripts) and selfcheckManifest (899 suites) all pass; the three regenerated artifacts (pin, tooling-belt, selfcheck-system manifests) are committed with the slice. Lint 0 errors, format:check clean. **Full sweep on the composed tree: 895 pass / 4 fail across all 899 suites** (durable record `~/workspace/.sweep-m11r/results.txt`) — the environmental trio plus `bgWhiteScene` in-sweep only; bgWhiteScene passes standalone on this tree (11 groups, exit 0), the standing governor-sensitive signature. No other suite failed.

## Next level

The pin turns "every surface has a contract" from a migration outcome into a standing law: the next surface anyone adds to the inventory breaks the build until it has a contract, a generator and a registered drift suite — which is the whole point of ruling 4. Two follow-ons already on record: the composed-stamp census resolution (kc1-followups.md), and §1.3 — when MegaMind's surface is built, its contract lands by reconciling this pin's exclusion, in the open.
