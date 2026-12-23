# Staging: claude/escher-record. INTERLOCK's record and library

Issue: #3023, phase P1 of the spec. The issue stays open for the measures, his answers, the jam and the ROOM.

## What it does

- **His record** (`personas/escher.mjs`): who he is, the questions he judges by, what he may and may not do, his four states, how he stands to the others. Surface name INTERLOCK; the real name is in code and docs only.
- **His library** (`personas/archive/escher/`): six prints and seven ways of working, each with its source page, plus the five shelves every persona has. Words only. No quoted line in his voice: Matt signs those.
- **His character file** (`docs/characters/escher.md`).
- **His seat**: last in the band, solos nothing, answers nothing yet. His rows in the tuning table are all empty.
- **The spec** as Matt pasted it, `docs/design/escher-interlock-persona-spec-2026-12-22.md` (the same file as in #3052).

## What changes on stage

Nothing. The three personas that are asked are named in `mindContract.js`, which is untouched, and the seats that solo or answer are the same lists as before. The DEV tuning panel shows one more seat. Where a local embeddings model is set up, his 17 tagged entries are indexed at idle with everyone else's (105 in all, 88 before); no other persona can read them.

## Choices for Matt

- He has no taste vector yet. One would put him among the voices a stage is scored against today; the spec gives him one together with his measures (P3).
- The two biographies used disagree on the town where he died, so it is left out.

## Checks

`personaKernel`, `band`, `personaTuning`, `chemistry`, `personaAdapters`, `personaArchive`: the record validates, his dates match his file, he is seated last and inert, a take or a taste file from before still reads, and no entry of his library says his real name.
