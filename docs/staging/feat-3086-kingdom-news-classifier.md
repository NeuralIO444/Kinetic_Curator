# Staging Report — `feat/3086-kingdom-news-classifier`

**Issue:** `#3086` slice 1 (KINGDOM NEWS LOG: `kc-news/1` — backstage classifier; Refs `#3086`, Slices 2–6 follow)

## Summary
Ships **Slice 1 (backstage, zero behaviour change)** of `docs/design/kingdom-news-log-spec-2026-12-23.md`:

- **`app/src/curator/kingdomFeed.mjs`:** Pure, deterministic `kc-news/1` classifier module beside `roomFeed.js`:
  - Classifies carried §2.1 NEWS events (`DICE_CAST`, `DIRECTOR_ROOM` change-only, `MIND_ROUTE` moved/landed/dropped, `BLOOM`, `MIND_DECISION` `lois` verdict/BURN only, `KEEP_ADD`).
  - Honest omission: uncarried Slice-2 events (`NEW_SEED`, `GOVERNOR_SHED`, `ARRIVAL`, `DEPARTURE`) and unknown events return `null`.
  - Hard §3.3 Queen wall: zero `queenView` / `queenLean` / `queenChannel` / `rhythmRecord` imports, zero clock/store/storage access, `reply.lean` and non-`lois` decisions always return `null`.
  - Promoted §2.4 STORY beats (`grudge`, `truce`, `reversal`, `callback:onthisday`/`grudge`, or `promoted: true`) with explicit optional `cites` and `≤ 1` published STORY/bar budget.
  - Pure `foldTakeToKingdomLog(entries, { max, includeBookCites })` guaranteeing byte-identical replay and book-absent parity (only `cites` omitted).
  - Bounded ring buffer (`KINGDOM_FEED_MAX = 60`).
- **`app/src/curator/kingdomFeed.selfcheck.mjs`:** Covers §12 Slice-1 acceptance criteria (fold purity, book-absent parity, classifier honesty, Queen non-import & deniability proof, story promotion & 1/bar budget, ring-buffer cap).
- Zero production behaviour change; nothing surfaces yet.

## Checks
- `kingdomFeed.selfcheck.mjs`, `roomFeed.selfcheck.mjs`, `queenDeniability.selfcheck.mjs`, `storyState.selfcheck.mjs`, `determinism.selfcheck.mjs`, `selfcheckManifest.selfcheck.mjs`, `format`, `lint`, `format:check`, `build`.
