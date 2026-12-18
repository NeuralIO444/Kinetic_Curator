# TL4.3 (#2744) — trails: Strandbeest family signature curves (folds #2473)

Branch `agent2/2744-beast-signature-trails`, local commits only, based on `agent2/2743-trails-render` (e5365c4). No push, no PR, no merge. Builder: Sonnet 5.5 (QA must be a different model). Closes #2473 (see the first finding).

## First, a finding you should rule on

**#2473's acceptance was already built.** The issue closed 2026-12-10 and `engine/cultureBeastTrail.mjs` (merged, with `cultureBeastTrail.selfcheck`) already gives the dish beast a deterministic, hashed, family-shared stamp trail behind `cultureDish`. The spec §5 and the research note still call it "unbuilt". That older trail is a *second* mechanism (stamps in `c.trail`, not `kc-trail/1`). TL4.3 therefore does the re-seat the issue asks for, **additively**: with TRAILS above 0 the dish beast also writes the shared record. The legacy stamp trail is untouched and is the off path, so the off world stays byte-identical. **Choice for Matt:** retire the stamp trail in a follow-up once a dish render path reads the shared record (it would move the dish's citizens hash, so it needs its own re-pins).

## What it does

A walking Strandbeest in the dish writes a per-citizen `kc-trail/1` ring (the same record TL4.1/TL4.2 built, via the TL4.2 stage). The ring is **signed**: it stores the uint32 hash of `footSignature(measures)`, the solver's own foot curve. The curve is never re-derived from genes (no gene-hash curve params, #1868's "never approximated" law); it is recomputed from the genes via `footSignature` whenever drawn. Same genes -> same curve -> same hash, so a family shares one signature, deterministically.

- `engine/beastTrails.js`: `writeTrail` placeholder replaced by `beastSignature(measures)` -> `{ curve, hash }` and `signatureHash(curve)` (the FNV-1a that `cultureBeastSignatureHash` already used, moved so both stamp the identical value; `cultureBeastTrail.mjs` delegates to it).
- `engine/trail.mjs`: a ring may carry an optional `sig` (`step(id,x,y,sig)`, `signatureOf(id)`); the snapshot key `sig` appears only on rings that carry one (a ring without one snapshots exactly as in TL4.1). Junk signatures are ignored.
- `engine/trailStage.mjs`: an item's optional `sig` is stamped on its ring and rides on its line; items without one publish exactly as before.
- new `engine/cultureBeastRecord.mjs`: `stepCultureBeastRecord`, `cultureBeastRecordLines`, `cultureBeastRecordFamilies` (signature hash -> the beasts that share it), `cultureBeastRecordHash`.
- `engine/cultureWorld.mjs`: `createCultureWorld({ trails })`, `setCultureTrails(world, amount)`, the step hook (`if (world.trails)` early return) and the hash fold (`if (world.trails)`).
- `hooks/useCultureWorld.js`: feeds the store's `layoutParams.trails` (the TRAILS dial) at birth and moves it with an effect (no world rebuild).

## Off is the legacy path

TRAILS 0 / absent: `world.trails` does not exist, the step hook is never entered, the object keys and `cultureWorldHash` are exactly as before (selfchecked, and on-then-off mid-run leaves the world identical to never-on: the record only reads). No `PERFORMANCE_VERSION` bump; no new take key (the dial is the existing TRAILS layout param, saved in the project already, absent = 0). **No new gate, so no `projectDocument.js` scene/rig row** (the issue says new gates get one; this adds a dial reading, not a gate). Old goldens: unmoved (the full sweep ran clean, see Verification).

## Fences

`liveLoop.mjs`, `liveResolve.mjs`, `particles.js`: **not touched, no grant used.** The whole wiring lives in non-fenced files (the culture world has its own shell hook and does not go through the resolver).

## Things you should know

- **Nothing draws it.** The dish has no render path (the never-drawn law for dish life stands), and the TL4.2 GL pass draws resolver layers only. This slice makes the data a renderer would read: `cultureBeastRecordLines(world)` (head first, each line with its `sig`). A dish render adoption is a later issue.
- **"Walking" = the crank is turning**, not displacement. A beast with no drive still creeps ~0.001 px/step on the solver's settle, which a displacement test reads as a mover and gives a slot; the stamp trail's law is "standing beasts sign nothing", so the record follows it. A ring already standing keeps following its beast to a stop and then dissolves.
- Beast position = its first living part (head first, the rehoming anchor). A seam wrap is a jump, so the stroke breaks (the record's teleport rule).
- The walker detector's per-beast crank memory is transient (not hashed or snapshotted); the world has no snapshot today. After a hypothetical restore a beast must turn its crank again before it is offered.
- The `beast/trails` cost row and registry note still describe the old curve-to-segments deposit. I did **not** re-measure it and did not rewrite the registry note (it would re-pin the cost declarations); `measuredCosts.mjs` carries a comment saying so. Flag if you want it re-priced.
- Not verified live: nothing was run in the app; the evidence is the selfchecks on a real world and real linkage genes (admitted strandbeests from `curatorAudition`).

## Choices for Matt (provisional)

Beat = 0.5 s of world time (the stage's 500 ms); the record shares the TRAILS dial (linger only, 0 off); line width/alpha/spacing/linger/caps are TL4.2's defaults (width 0.12 x a 50 px default size = 6 px in the 1920 x 1080 dish, opacity 0.6, spacing 10 px, 4 beats, 64 x 48); `sig` is the whole 32-bit hash. Opinion (mine): a 6 px head is thin for a beast the size of the dish's; tune when a render path exists.

## Verification

Selfchecks: `cultureBeastRecord.selfcheck` (6: signed with the solver curve and no second curve derived / writeTrail gone; family shares a signature, a stranger differs; walker leaves a signed line with its head on the beast, a standing beast leaves nothing and takes no slot; twin worlds bit-identical and the world hash covers the record; off byte-identical and on-then-off untouched; dial scales linger only and the signature round-trips a snapshot), plus new rows in `trail.selfcheck` (17) and `trailStage.selfcheck` (10). Grepped every suite that references a touched file (culture*, beast*, motion*, host/parity, kc* record manifests) and ran them: all green. Lint 0 errors / 11 baseline warnings, `format:check` clean, `build` green. Manifests regenerated (selfcheck system, record index/contracts).
