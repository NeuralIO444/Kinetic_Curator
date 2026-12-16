# Docs sync — staging report (ember/docs-sync-2026-12-16)

**Scope:** README.md, CHANGELOG.md, docs/wiki-home.md, NEXT_ISSUES.md only. No code files touched.
**Base:** origin/main at 3351818a (TL2.3, PR #2865, merged 2026-12-15).
**Last prior sync:** PR #2805 (2026-12-11), current through 2026-12-10 main.

## Census
22 commits landed between the sync base (ea6a7337) and 3351818a. The docs described none of them: teamLab TL1.1–TL1.4 + TL2.1–TL2.3, OV1 overprint (#2857), the CAST clock-restart fix (#2856), FM1 (#2858), the #2709 deal wiring (#2852) + BEATS leans (#2853), the #2362 ranker bind (#2809), the dish creature pure rig (#2851), TEST DRIVE T3 (#2849), the #2781 capture rig (#2808), the stills bake-wait fix (#2803), the #2801 GL fixes (#2802, #2807), and the GARDEN + beat-clock specs (#2810, #2811). Two of those (PRs #2802, #2803) were the items the Dec-11 sync deliberately excluded as not-yet-merged; they have since merged and are recorded now.

## Changes
- **CHANGELOG.md** — one new top "Unreleased" entry dated 2026-12-16, 10 bullets, citations from git log subjects. TL issue numbers verified against the issues themselves (TL1.1 = #2732, TL1.2 = #2733 — an early draft had them shifted by one; corrected before commit).
- **README.md** — release line re-dated 2026-12-15 and extended (teamLab motion law + bloom, OV1, the deal wiring, the ranker bind, FM1, the capture rig); three new "Now on main" bullets (motion law, bloom, OV1); "Not done" gains the teamLab remainder as its first item — everything else on that list was re-checked against the 22 commits and none of it shipped.
- **docs/wiki-home.md** — one highlight bullet added (teamLab + OV1), the "landed since last sync" line replaced, the "Since 0.9.0" paragraph extended, footer re-dated 2026-12-16.
- **NEXT_ISSUES.md** — a dated live-queue snapshot added at the top (101 open issues, the 2 open PRs, the publish-train state, Matt's two gates); the historical tables below are untouched. The Dec-11 sync left this file out as a separate census; it is included this time at Matt's direct ask ("todo").

## Deliberately left
- **#2864 and PR #2866 are described as open, not shipped** — neither has merged; only git log on main counts as shipped.
- **TL3.2–TL5.2 are described as built/stacked, never as on main.**
- **Version number** — unchanged; entries stay "Unreleased" above 0.9.0 per the file's convention.
- **Prettier** — root/docs markdown is non-conformant on pristine main too; edits follow each file's existing style, per the Dec-11 precedent.
