# Casting C7 (#2602) — Book → Look → Voice

Branch `agent2/2602-casting-c7`, stacked on `agent2/2601-casting-c6` (PR #2685).

## What changed
- New `data/castChapter.js` (pure): `castForChapter(chapterId)` → `{ style, countRange, roomRange }`, derived from the chapter id alone (nothing stored, so a replayed landing re-derives it). House default until C8 stock lands. `clampLookCast`, `heroStyleWeights`, `castBookLookVoice`.
- `layoutSlice.scopedChapterLook`: the landing clamps the Look's `castCount` / `castRoom` into the landing chapter's ranges, in the same breath as `worldForChapter`. Locked dials are untouched; keys the Look does not carry are not added (no hash move). CHAOS / the opener leave no chapter, so nothing clamps.
- Selfcheck `castChapter` (6 checks), registered in `selfcheck.manifest`.

## Verified
Precedence chapter > Look > Voice, lock > all; clamping; same chapter → same cast; no/unknown chapter → null and no clamp. CAST off is untouched (no key added, no render path changed). Golden placement hash not re-blessed.

## Honest gaps
- The Voice lean is computed (`heroStyleWeights`) but not yet consumed: `castStage` picks heroes without a style input and the pool has no per-hero style read, so wiring weights into the pick is a follow-up (needs a style on hero tiles). Nothing sets count/room from a Voice.
- No store-level test of the landing clamp: no shipped Look carries `castCount`/`castRoom` yet, so the clamp is exercised through the pure function only.
- No screenshots (no GL capture in the sandbox).

## Choices for Matt
1. House chapter cast: count 1–5, room 0.2–0.6, no style lean, for every chapter until C8 (#2603) drafts per-chapter stock.
2. Style weights: chapter style 2, each Voice style +1.
3. Whether the Voice lean should reach `castStage`'s pick in this stack or wait for hero styles.
