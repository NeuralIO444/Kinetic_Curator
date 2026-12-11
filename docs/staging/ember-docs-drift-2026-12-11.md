# Docs-drift repair — staging report (ember/docs-drift-2026-12-11)

**Scope:** README.md, CHANGELOG.md, docs/wiki-home.md only. No code files touched.
**Base:** origin/main at 5778f4a6 ("docs: render engine review 2026-12-10", PR #2800).
**Last prior sync:** PR #2648 (committed 2026-12-02), whose text is dated 2026-12-01. A Dec 1, 2026 review had already found the docs ~3 weeks stale; they were synced then and drifted again over Dec 2–10.

## Census — what was stale, with the git evidence

Source of truth: `git log` on origin/main. 66 commits landed between the sync commit (3aa13eeb) and the base head. The docs as synced described none of them, and five Dec-1 landings the sync text had left "in flight" were never picked up.

### CHANGELOG.md — missing a whole entry

No entry existed for anything after 2026-12-01. Unrecorded, all on main:

- Casting C4–C10 + follow-ons: PRs #2680, #2686, #2687, #2689, #2692, #2700, #2782 (Dec 7–9).
- The #2707/#2709 integration: PRs #2708, #2710–#2713, #2715, #2716, #2726, #2727 (Dec 8–9).
- TEST DRIVE T1/T2: PRs #2730, #2754 (Dec 9–10).
- CULTURE remainders: PRs #2784 (#2473), #2785 (#2474), #2786 (Dec 9–10).
- Contract migration steps 1–11 (#2444): PRs #2658–#2670 (Dec 3–6), inventory PR #2655.
- Persona interface slices 4–5 (#2461): PRs #2656, #2657; per-persona heads (#2362): PRs #2654, #2672, #2714, #2699.
- Diagnostic tools (#2703): PRs #2729, #2788, #2789; bridges PRs #2790, #2792; ?perf=1 PRs #2704, #2783, #2702.
- Rebuild B4 + bounds: PRs #2682, #2678 (Dec 8).
- Dish/stage: PRs #2793 (magnet auto-drop), #2701 + #2706 (Slicer), #2705 (tag-bound palettes), #2676 (scanography), #2673 (finger painting), #2677 (camera button), #2681 (TYPE OFF), #2671 + #2698 (settle switch).
- Docs/specs: PRs #2731, #2780, #2787, #2800, #2725.
- Recorded late (landed Dec 1, left "in flight" by the sync text): Casting C0–C3 (PRs #2620, #2639, #2636, #2653), Rebuild B2 + hardening + dash field (PRs #2643, #2651, #2649), paused-stage fixes (PRs #2644, #2650), MORE ▸ (PR #2622).

### README.md — summary and "Not done" both wrong

- Header release line dated 2026-12-01 and missing all of the above; "the Rebuild's first slices" understated a program whose B0–B4 are all resolved.
- "Not done" listed as unbuilt five things that have shipped or closed:
  - Casting (epic #2594) — C0–C10 on main; issue verified CLOSED via gh.
  - CULTURE remainder (#2473, #2474) — both merged (PRs #2784, #2785).
  - Rebuild B3/B4 (#2632, #2633) — B4 merged (PR #2682); #2632 verified CLOSED (completed) via gh; the #2617 record call is also CLOSED.
  - Paused-stage cost (#2638, #2645) — fixes merged Dec 1 (PRs #2644, #2650).
  - Persona interface remainder (#2461) — slices 4–5 merged; issue verified CLOSED via gh.
  - Constructs stage mapper (#2373) — verified CLOSED (completed) via gh; only the asset panel redesign (#2543, verified OPEN) remains from that line.
- "Not done" also called the ferrofluid fine-field draw (#2178) "unbuilt" — commit 46c4b789 (PR #2592, Dec 1) records it as superseded by the clump retirement.
- The Full WebGL line predated the ?perf=1 GPU flag toggles (PR #2783), which let each kernel flag flip live from the readout.

### docs/wiki-home.md — one stale line + footer

- "In flight: Casting … and Rebuild" — both landed (evidence above).
- Highlights predated the integration, TEST DRIVE, and the diagnostic tools; footer read "synced 2026-12-01".

## What I changed

- **CHANGELOG.md** — one new top entry in the file's existing style ("## Unreleased — … (2026-12-11)"), 13 bullets covering the 66 commits plus the recorded-late Dec-1 items, each with issue/PR citations taken from git log subjects. No version number invented: the file's convention is dated "Unreleased" entries above 0.9.0, and 0.9.0 stands.
- **README.md** — header release line moved to 2026-12-10 (the base head's date) with the new work folded into the existing summary sentence; five new "Now on main" bullets (Casting, One list per kind, TEST DRIVE, Contracts + persona interface, Diagnostic tools, Dish + stage lately) and the CULTURE and Rebuild bullets extended in place; the "Not done" list cut from 13 bullets to 8 — only items git log + issue state prove are still open remain, and the WebGL line now carries the #2783 toggles and the #2178 supersession.
- **docs/wiki-home.md** — "In flight" line replaced with what landed, two highlight bullets added (one list per kind; diagnostic tools/TEST DRIVE), the "Since 0.9.0" paragraph extended by one sentence, footer re-dated 2026-12-11.

## What I deliberately left, and why

- **The bake-wait fix and the gpuSwarm default-on flip** — named in the dispatch brief, but **not on main** at this branch's base: git log at 5778f4a6 contains no such commits (they exist as open PR #2803 and an unpublished branch respectively). The brief's own rule — only what git log proves is on main counts as shipped — excludes them. They get their changelog lines when they merge.
- **PR #2802 (fluid culture-texture fix)** — same reason: open, not merged at base.
- **The teamLab epic (#2717)** — only its spec is on main (PR #2731); no slice has shipped, so it appears in the changelog's docs bullet and nowhere as a feature.
- **The #2707 CURATOR swap build** — ruled, but gated on Matt's TASTE v5 retrain and not built; not claimed anywhere. The docs say v4 files are refused "until retrain", which is the true state.
- **BUGLIST.md and NEXT_ISSUES.md** — living ledgers with their own sync rhythm, outside this job's named scope (README, Changelog, wiki-style docs). NEXT_ISSUES in particular is a queue snapshot that goes stale by design between syncs; rewriting it is a separate census.
- **Prettier formatting of the three files** — `npx prettier --check` flags all three, but it flags the pristine origin/main versions identically: these root/docs markdown files were already non-conformant, and the repo's `format:check` runs over the app/ tree. A wholesale reformat would bury this repair in a style diff, so the edits follow each file's existing style instead.
- **Version number** — no new version invented; the entries stay "Unreleased" above 0.9.0 per the file's standing convention.

## Verification

- `node scripts/kcDocsBorderline.selfcheck.mjs` (app/) — **OK**: 15 entries, byte-pinned to a fresh generation; no regeneration was required, so no contract files changed.
- Neighbouring suites that read docs text: megamindLink (21), lootSession (7), lootStarter (6), doctrines (10) — all pass.
- `git status` at commit time: only README.md, CHANGELOG.md, docs/wiki-home.md and this report.

## Draft PR body

Docs-only maintenance sync: README, CHANGELOG and the wiki home brought current through main head 5778f4a6 (2026-12-10). One new changelog entry (Casting complete, the #2707/#2709 integration + TASTE v5, TEST DRIVE, the CULTURE remainders, the #2444 contracts, the persona interface, the gl-inspector diagnostic tools, magnet auto-drop); the README's "Not done" list cut to what is verifiably still open. Every claim traces to a git log subject or a checked issue state; open PRs are not narrated as shipped. Census: docs/staging/ember-docs-drift-2026-12-11.md. Docs-only — no localhost ceremony per SOP; kcDocs contract selfcheck green.

No issue
