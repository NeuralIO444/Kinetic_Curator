# Staging report — #2763 Loot PG3: declare PAINT / LIGHT per system in the strata record

Branch: `feat/2763-pg3-strata-paint-light` · Issue: #2763 (Refs #2361, `docs/design/loot-gaps-spec.md` §2, `docs/design/pigment-survey.md` §6) · Base: `origin/main` `277baf5f`

## What was built

Declares `PAINT` / `LIGHT` / `MULTIPLY` per colour-mixing system as frozen data in the strata record, fail-closed on undeclared systems:

- `app/src/gl/pigmentStrata.mjs` (new) — exports frozen `COLOR_MIX_LAWS` (`PAINT`, `LIGHT`, `MULTIPLY`), `COLOR_MIX_STRATA`, `STRATA_COLOR_MIX_SYSTEMS`, `STRATA_SYSTEM_IDS`, `AMBIGUOUS_PG0_REFS`, `colorMixLawFor(systemId)`, and `assertAllSystemsDeclared(systemIds)`.
  - `PAINT` (`spectral: true`): `wet-deposits` (P2/P3, already KM #1811), `wet-over-composite` (P8), `dish-pigment` (P4/P5), `ground-lean` (P6), `dish-creature-drying` (P7).
  - `MULTIPLY` (`spectral: false`): `riso-overprint` (P9 — plain multiply, NOT spectral per Matt's 2026-12-09 ruling L1).
  - `LIGHT` (`spectral: false`): `accum` (L1), `glow` (L1), `bloom` (L1), `palette-mix-dissolve` (L2).
  - PG0 §4 ambiguous sites (`A1`–`A9`) are intentionally left undeclared until Matt rules on each one.
- `app/src/gl/pigmentStrata.selfcheck.mjs` (new) — 6 checks pinning frozen data, module existence on disk, PG3 + L1 rulings, full PG0 ruled-ref coverage (`P2`–`P9`, `L1`–`L2`), zero silent declarations of `A1`–`A9`, fail-closed rejection of undeclared/inconsistent systems, and zero runtime imports.
- Registered `node src/gl/pigmentStrata.selfcheck.mjs` in `app/selfcheck.manifest` at its sorted position and regenerated `app/scripts/selfcheckSystem.manifest.json` (`node scripts/writeSelfcheckManifest.mjs`).

## Verification

- `node src/gl/pigmentStrata.selfcheck.mjs` — 6/6 checks passed
- `node src/gl/pigmentPaint.selfcheck.mjs` — 9/9 checks passed
- `node scripts/selfcheckManifest.selfcheck.mjs` — 11/11 checks passed
- `node scripts/kcContractPin.selfcheck.mjs` — OK (22 sections, 14 contracts byte-pinned)
- `npm run lint` — clean
- `npm run format:check` — clean
- `npm run build` — clean

## Choices for Matt

- Ambiguous PG0 survey sites (`A1`–`A9`: WASH/INJECT/voice crossfades, wash/plate ramps, quad two-channel composite, layer blend modes, coalesce membrane, dish creature shading) stay undeclared until ruled.

## Not done (by design)

- Pure data declarations only; no live rendering path or golden hash is modified.
- No merge — waits on Matt's review and CI.
