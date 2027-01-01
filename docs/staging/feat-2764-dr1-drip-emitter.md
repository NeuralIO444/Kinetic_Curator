# Staging report — #2764 Loot DR1: drip: the pure emitter

Branch: `feat/2764-dr1-drip-emitter` · Issue: #2764 (Refs #2412, `docs/design/loot-gaps-spec.md` §3, ruling L3) · Base: `origin/main` `277baf5f`

## What was built

Pure, deterministic drip emitter foundation (no ACCUM wiring yet — that is DR2 #2765; no Canon record or arming Look yet — that is DR3 #2766):

- `app/src/engine/dripEmitter.mjs` (new) — exports `DRIP_DEFAULT_ANGLE_DEG` (`90` = canvas down, L3), `DRIP_MAX_SITES_PER_MARK` (`4`), `DRIP_MAX_SITES_PER_FRAME` (`64`), `DRIP_MIN_WETNESS` (`0.05`), `DRIP_BASE_RATE` (`1.0`), `sanitizeDripAngle`, `dripDirection`, `dripConfigFromLayout`, `emitMarkDripSites`, and `emitDripSites`.
  - Unarmed Look → emits zero sites regardless of wetness (wetness never arms an unarmed Look).
  - Scanography armed (`scanoKnobsFromLayout(layoutParams).armed`) → stands down and emits zero sites even when drip is armed (the two never coexist).
  - Armed Look → emits deterministic seeded drip sites (`engine/prng.js` `mkRng`) along each mark's lower edge (facing the drip direction; canvas down by default, rotated by optional per-Look `dripAngle`), rate scaled by wetness, hard-capped per mark and per frame.
  - Marks and `layoutParams` are never mutated; `itemDistort` `melt` is untouched and out of scope.
- `app/src/engine/dripEmitter.selfcheck.mjs` (new) — 7 checks pinning unarmed = zero, scanography = zero, deterministic lower-edge emission, optional `dripAngle` rotation, wetness scaling, hard caps per mark and per frame, mark immutability, and DR1 scope.
- Registered `node src/engine/dripEmitter.selfcheck.mjs` in `app/selfcheck.manifest` at its sorted position and regenerated `app/scripts/selfcheckSystem.manifest.json` (`node scripts/writeSelfcheckManifest.mjs`).

## Verification

- `node src/engine/dripEmitter.selfcheck.mjs` — 7/7 checks passed
- `node src/engine/choreo/choreo.selfcheck.mjs` — 25/25 checks passed (mover lock clean)
- `node scripts/selfcheckManifest.selfcheck.mjs` — 11/11 checks passed
- `node scripts/kcContractPin.selfcheck.mjs` — OK (22 sections, 14 contracts byte-pinned)
- `npm run lint` — clean
- `npm run format:check` — clean
- `npm run build` — clean

## Choices for Matt

- `DRIP_MAX_SITES_PER_MARK = 4` — modest default hard cap per mark per emission step.
- `DRIP_MAX_SITES_PER_FRAME = 64` — modest default hard cap across the stage per emission step.
- `DRIP_MIN_WETNESS = 0.05` — wetness floor below which an armed Look emits nothing.
- `DRIP_BASE_RATE = 1.0` — default rate multiplier inside an armed Look.

## Not done (by design)

- No ACCUM deposit wiring (DR2 #2765), no `layout-modes.js` defaults (scanography pattern), no Canon record or arming Look (DR3 #2766).
- No merge — waits on Matt's review and CI.
