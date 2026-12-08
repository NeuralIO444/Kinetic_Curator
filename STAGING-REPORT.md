# Casting C9 (#2604) — QUEEN recasts on phrase, 1-beat ease, locks hold

Branch `agent2/2604-casting-c9`, stacked on `agent2/2602-casting-c7` (PR #2686).

## What changed
- `curator/castRecast.mjs` (pure) + `castRecastLive.js` (bus driver, started in `App.jsx`): on a phrase boundary (`clock:bar`, `PHRASE_BARS`) the QUEEN decides whether this phrase recasts; one decision per phrase, never mid-phrase. KINETIC taps and Look presets restart her count. Her recasts are an epoch counter.
- `engine/castLive.js`: `castForLayer` takes `epoch` (folded into the cast seed — epoch 0 is the seed, byte-identical) and `lockSlots` (a pinned slot keeps its hero's slot, asset and spot from the standing cast through ANY recast, press or QUEEN). `castSignature` appends them only when set, so C6 stamps from before still match. New `easeCast` / `castEaseStep`: a QUEEN recast eases over one beat (glide / grow in), no one-frame snap; a press snaps (presses recast immediately).
- `liveResolve.mjs`: reads `input.castRecast` / `input.castLocks`; stamps the BASE cast (C6), draws the eased one, so replay re-eases from the same inputs. `liveLoop.mjs` stamps `castRecast { epoch, beatMs }` and `castLocks` only when they stand.
- Selfchecks `castRecast` (5) and `liveResolve.castRecast` (4), registered.

## Verified
No recast mid-phrase; her call decides; lock survives a recast; the take replays frame-identical across a recast (with and without stamps); epoch 0 / no locks is byte-identical to C6. CAST off untouched; golden hash not re-blessed.

## Honest gaps
- `castLocks` is an input the loop stamps from `state.castLocks`; no store field or Cast-list UI sets it yet (spec rule 14), so locks are exercised through the resolver only.
- The ease state is per-layer and not in `snapshotState`: a take that starts mid-ease starts from the base cast (no glide for that one recast).
- The QUEEN's "call" is the every-N-phrases rule; no persona signal feeds it yet (the `call` hook is there).
- No screenshots (no GL capture).

## Choices for Matt
1. She recasts every 2nd phrase (`CAST_RECAST_EVERY`).
2. Ease: one beat, smoothstep.
3. A press restarts her phrase count.
