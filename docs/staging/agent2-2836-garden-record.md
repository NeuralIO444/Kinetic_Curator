# agent2/2836-garden-record — GARDEN GD0: the behaviour record, pools, the draw and the stamp (#2836)

**Grant.** Matt, 2026-12-20: "Grant BC1's liveLoop split, then GD0". BC1 (#2938) merged first; this slice touches no one-writer file.

**Change.** Pure data only. Nothing goes on stage: the garden law is 0 (off), so no take or frame changes.

- New `engine/garden.js` (spec `docs/design/garden-spec.md` §2–3):
  - **`kc-behave/1`, the door `sanitizeBehave`.** It returns a normalized copy or null. It is forgiving inside a record: values clamp, unknown enums take their default, and unknown fields are dropped. The id is content-addressed (`behave:` + fnv64 over canonical JSON, the gait door's law) and is always recomputed.
  - **The open family table `BEHAVE_FAMILIES`:** `oscillate` (targets, wave, edge, period, spread), `follow` (leader path, lag, home spring) and `morph` (layout, out / hold / back). The morph trip fits the 16-beat phrase (G12): hold gives way first.
  - **Lists:** `sanitizeBehaveRecords` (de-duplicated, capped at 64, newest kept) and `bankBehaveRecord` (idempotent).
  - **Pools (G4):** `gardenPools(items, styleOf)`. Every item joins its Canon style's pool and its cast role's pool (lead, supporting or ground). Members are sorted, so pools don't depend on stage order.
  - **`gardenDraw(seed, i)`** on the newly registered `garden` RNG channel (noise group, `kernel/rng.js`).
  - **The stamp:** `GARDEN_LAW_VERSION 0`, `LIVE_GARDEN_LAW 0`, `gardenStamp` (empty for 0) and `checkGardenStamp` (fail-closed: absent means off, and any present value is refused by name).
- New `data/canon/garden.js`: three behaviours per Canon style (11 × 3), one per family. Each comes from a per-style lean (amplitude, period, wave, lead channel, leader path, layout) scaled under modest per-channel caps. Every record is a fixed point of the door.
- The doors:
  - `gl/performanceFile.mjs`: `checkPerformance` refuses a present `garden`. The recorder takes `garden = LIVE_GARDEN_LAW` and stamps nothing for 0.
  - `state/projectDocument.js`: `parseProject` refuses a present `garden`.
- `scripts/kcRecordContracts.mjs`: `kc-behave` joins the stage-records group. The manifests are regenerated.
- **Fix found by the selfcheck:** a target that clamped to 0 (a negative amplitude) was carried as a dead channel. It is now dropped, so `{ y: 0.2, rot: -5 }` stores as `{ y: 0.2 }`.

**Proof.** `engine/garden.selfcheck.mjs` (9 checks):

- A: the door (null cases, clamps and defaults, the content id, the morph fit).
- B: lists and banking.
- C: Canon (3 per style, one per family, door fixed points, under the caps, no id collisions).
- D: pools.
- E: the draw (registered, deterministic, in [0, 1), its own stream).
- F: the stamps (recorder emits none; take and project doors refuse a present one).

Locally, 263 of 263 related suites pass (every suite reading rng / performanceFile / projectDocument / Canon / record manifests). Lint and prettier are clean.

**Choices for Matt** (modest defaults, all in `data/canon/garden.js`):

1. **Per-channel caps** `CANON_GARDEN_CAPS`: x/y 0.35, rot 18°, scale 0.12, hue 24°, alpha 0.25. A style's lean scales under these.
2. **Per-style lean:** the precise styles (swiss, bauhaus, techno, pixel) tick square or saw over 1–2 beats; japanese and engraved breathe on 8-beat sines; organic 6; grunge, memphis and marks wander or bounce on triangles; op swells on a 4-beat sine.
3. **The oscillator's second channel:** 35% of the lead's amplitude on rot (or y when rot leads).
4. **Morph timing:** 4 out, 4 hold, 4 back of a 16-beat phrase, home by its end.
5. **Follow:** lag 0.5 + (1 − amp) beats; home spring 0.4 + 0.4 × (1 − amp).

**Next.** BC0 (#2812, granted), then GD1 (#2837), which puts law 1 on stage with its resolver hook granted per slice.
