# Staging report — #3077 THE ROOM: four seats, compact cards, full-width log

Branch: `feat/3077-room-four-seats` · Issue: #3077 (phase P4 of #3023; `docs/design/escher-interlock-persona-spec-2026-12-22.md` §8 & §10) · Base: `origin/main` `277baf5f`

## What was built

Re-grids THE ROOM to the approved 4-seat compact layout with full-width voice/stage-note log and 56×13 dot-grid glyph strips (no faces):

- `app/src/panels/directors/roomGlyphs.mjs` (new) — pure 56×13 dot-grid pattern tables (`GLYPH_COLS = 56`, `GLYPH_ROWS = 13`) for all four seats (`cover`: single bloom; `overlap`: three overlapping blooms; `interlock`: five counter-rotating gear-asterisks; `seat-open`: dim pulsing dot) and state-to-motion mapping (`BURN` faster/denser, `FLOW` full breath, `LAID OUT`/`none` still & dim).
- `app/src/panels/directors/RoomGlyphStrip.jsx` (new) — crisp letterbox `<canvas>` strip respecting `prefers-reduced-motion: reduce` and carrying `data-motion` (`still` | `turning`).
- `app/src/panels/directors/RoomCodec.jsx` + `app/src/styles/panels.css` — row 1 renders the 4-seat `.room-directors` row (COVER · OVERLAP · INTERLOCK · SEAT OPEN, dashed/dim vacant placeholder, name + state on one line); row 2 renders `.codec-transcript` full-width across the panel with INTERLOCK lines rendered as stage notes (`.stage-note`); row 3 renders compact full-width `<HornStrip />`; row 4 renders `.codec-footer`. Readout only (zero buttons).
- `app/src/panels/directors/roomGlyphs.selfcheck.mjs` (new), `app/src/panels/directors/hornStrip.selfcheck.mjs` (updated for row 3/4 full-width grid), `app/src/curator/roomDither.selfcheck.mjs` (updated RoomCodec wiring check to `<RoomGlyphStrip>` while keeping `RoomFaces.jsx` pins intact), `app/src/components/colorTribes.selfcheck.mjs` (allowlisted `RoomGlyphStrip.jsx` for OVERLAP/Davis `--kc-davis` token per DS rule 6), `app/e2e/room-codec.spec.js` (updated caption-width check for grid-sized cards).
- Registered `roomGlyphs.selfcheck.mjs` in `app/selfcheck.manifest` and regenerated `app/scripts/selfcheckSystem.manifest.json` + `app/scripts/kcPanelsHooks.manifest.json`.

## Verification

- `node src/panels/directors/roomGlyphs.selfcheck.mjs` — 5/5 checks passed
- `node src/panels/directors/hornStrip.selfcheck.mjs` — 5/5 checks passed
- `node src/curator/roomDither.selfcheck.mjs` — 14/14 checks passed
- `node src/curator/hornFaces.selfcheck.mjs` — 14/14 checks passed
- `node src/components/colorTribes.selfcheck.mjs` — 5/5 checks passed
- `node src/personas/callsignSweep.selfcheck.mjs` — 20/20 checks passed
- `node scripts/selfcheckManifest.selfcheck.mjs` — 11/11 checks passed
- `node scripts/kcContractPin.selfcheck.mjs` — OK
- `npm run lint` — clean
- `npm run format:check` — clean
- `npm run build` — clean

## QA round 1 fixes

- Every live director state now moves: CUT, BLOOM, UGLY/SIFT and STUCK no longer freeze as "still".
- SEAT OPEN is a dim **blinking** dot (Matt, 2026-12-24: "Keep it open"), still under reduced motion.
- The figures move on the QUEEN's groove: the phase is read from the one musical clock (`getMusicalTime().pos`), not accumulated from a wall-clock timer; a stopped clock is a still figure.
- Reduced-motion follows the OS switch live; the canvas keeps its 56:13 shape (no stretched dots); an invented mind word on COVER keeps his honest tempo (as OVERLAP already did); `r.bar != null` guard.
- `hornFaces.selfcheck` CSS anchor restored (`container-type` first in `.room-codec`).

## Not done (by design)

- **Order:** the issue says "After the creatures (#2828 to #2830)". This PR is opened as a **draft** for Matt's eyes only; it should not merge ahead of the creatures.
- "A clip and Matt's yes" — waits on Matt (localhost preview: `cd app && npm run dev`, DIRECTORS tab).
- The Director phase machine gets no seat (Matt, 2026-12-24); SEAT OPEN carries no record.
- `RoomFaces.jsx` stays untouched for any legacy references.
