# agent2/2844-gd8-shed — GARDEN GD8: governor shed rungs (#2844)

Stacked on GD6 (`agent2/2842-gd6-trails`, a94fb14). Pure build; the resolver and loop hook waits for its turn. **Nothing
changes on stage yet.**

## Rulings

- Spec G18 (water first, moves last: motion bloom → trails → wakes → water carry → amplitudes relax to the drift floor),
  §3 (amplitude multipliers, relax last), G21 (still marks stay flat), WEAVE W4 (#2902: the weave slot is left, not built).
- Every rung is reported, never silent.

## Change

`engine/gardenShed.mjs` (new, pure):

- `GARDEN_SHED_RUNGS`: bloom → weave (slot, `inert: true`) → trails → wakes → water → relax.
- `gardenShedFor(level)` → `{ level, bloom, trails, wakes, water, relax, report }`. Booleans are TRUE when that feature
  is off. Cumulative. `report` names each shed rung in order (`garden-bloom`, `garden-weave-slot`, `garden-trails`,
  `garden-wakes`, `garden-water`, `garden-relax`). The GD6 names match `gardenShedReport`.
- `gardenShedInput(level)` → the `input.gardenShed` shape both GD6 and the later seams read: `{ bloom, trails, wakes,
water, relax }`, or `null` at level 0 so an unshed frame carries nothing new.
- `gardenRelaxStep(progress, relaxing, dBeats, law)` → relax progress 0..1, slewed by motion beats over `relaxBeats`.
- `gardenRelax(amp, { progress }, law)` → `amp × (1 + (driftFloor − 1) × ease(progress))`. Pass `amp = 1` for the multiplier
  alone (the `relax` key of GD5's amp object). Under a law that does not relax (v0) it returns `amp` unchanged.

Level range 0..6. Junk input reads as 0; over-deep reads as 6; fractions floor.

`engine/gardenShed.selfcheck.mjs`: 10 checks (A order, B cumulative and clamps, C report, D inert weave, E relax ramp and
recovery with no jump, F level-0 parity, G determinism, no clock or random in the module).

`app/selfcheck.manifest`: one line after `gardenTrails.selfcheck.mjs`. Manifests regenerated with the six writers.

## Hook (granted per slice; to wire at its turn)

Nothing below is written. Each line is for the turn that wires it. The GD6 hook already reads `input.gardenShed?.bloom`
and `?.trails`, which match the shape above.

### Governor source (outside the current grant; needs Matt's word)

`hooks/governorCuts.js`: a cut `kind: 'gardenShed'` that steps `s.gardenShedLevel` 0 → 6 (one rung per step), with a
restore entry in `GOVERNOR_RESTORE_CUTS`. Its place in the ladder is Choice 4. In `shedSummary(s)`, append
`...gardenShedFor(s.gardenShedLevel).report` (the DEV readout names every rung shed).

### `gl/liveLoop.mjs` (granted per slice)

1. Import: `import { gardenShedInput } from '../engine/gardenShed.mjs'; // GARDEN GD8 (#2844)`
2. Beside the `trailsShed` stamp (~1326), once per frame:
   ```js
   const gardenShed = gardenShedInput(s.gardenShedLevel); // GARDEN GD8: null at level 0
   // in the input object, after the trailsShed spread:
   ...(gardenShed ? { gardenShed } : {}),
   ```
3. When GD5 lands (its wake-tag and water lines are not in this branch):
   ```js
   if (!gardenShed?.wakes)
     for (const inst of contract.instances)
       inst.wakeTag = gardenWakeTag(/* as GD5 */);
   gardenWet = gardenShed?.water
     ? null
     : wet.wetMode === "live"
       ? wet.wetAmount
       : null; // GD8: water shed
   ```

### `gl/liveResolve.mjs` (granted per slice)

1. Import: `import { gardenRelax, gardenRelaxStep } from '../engine/gardenShed.mjs'; // GARDEN GD8 (#2844)`
2. State beside GD6's `gardenTrails`: `let gardenRelaxP = 0;` (plus `gardenRelaxP = 0;` in reset).
3. Per resolve, after the GD block's `frameLaw` is known. `dBeats` is this frame's motion-beat step (a seek, when it is
   negative or more than SEEK_BEATS, counts as 0):
   ```js
   const gShed = input.gardenShed ?? null; // GARDEN GD8
   gardenRelaxP = gardenRelaxStep(
     gardenRelaxP,
     gShed?.relax === true,
     dBeats,
     frameLaw,
   );
   const relaxMul = gardenRelax(1, { progress: gardenRelaxP }, frameLaw);
   ```
4. GD1 path: multiply the GD amplitude by `relaxMul`. GD5 path: `amp: { ...amp, relax: relaxMul }` in `gardenCouplingFrame`.
5. Water (when GD5 lands): `const gardenWater = gShed?.water === true ? null : gardenWaterFrom(…)` (the carry eases home).
6. Snapshot: add an optional key `...(gardenRelaxP > 0 ? { gardenRelaxP } : {})` beside GD6's optional key. Restore:
   `gardenRelaxP = Number.isFinite(snap.gardenRelaxP) ? snap.gardenRelaxP : 0;`

Trails and bloom need no further line: GD6's `input.gardenShed?.trails !== true` and `?.bloom !== true` already read it.

## Proof

- `engine/gardenShed.selfcheck.mjs`: 10 / 10 checks pass.
- Manifest suites run with `RUN_DIR=/home/claude/wt-gd8/app runlist.sh`: 15 / 15 exit 0 (the new suite, `selfcheckManifest`,
  garden ×4, governor ×9 incl. `governorRelax`).
- ESLint clean on both new files; prettier clean on both new files.
- Level-0 parity is proven at the input and reader level: `gardenShedInput(0) === null`, and GD6's expressions come out
  "up". The full GD6 output at level 0 against no flags is not separately tested; it follows from D (level 1 and 2 give the
  same tags), but a direct level-0 check is worth adding at wiring.

## Choices for Matt

1. **Weave slot counts as a level.** Level 2 sheds the (inert) slot, so the level→rung map stays fixed when WV4 builds it.
   The report names it (`garden-weave-slot`) while shed. The alternative is to drop it from the count until WV4.
2. **Relax is a progress ramp kept by the resolver**, not a governor timer: it slews by motion beats over `relaxBeats`, so
   a seek or a take replays it. Its progress rides an optional snapshot key.
3. **Wakes and water.** Wakes shed = pools stop pushing one another (no `wakeTag`). Water shed = the carry eases home and the
   field is no longer read. Both are reversible, and both are GD5 lines that wait for GD5.
4. **Ladder place.** Recommended: the garden rungs go after the travel cut (1.6) and before the quality tier step (cut 2), so
   GARDEN sheds before the picture's tier. This is a fork in `governorCuts.js`, which is outside the current grant.
5. **Relax under v0 is a no-op.** GARDEN is off under every v0 take, so this changes nothing today.

## Next

- Ask for the grant on `governorCuts.js` (cut and readout), then wire the hook above at its turn.
- GD5's wake and water lines wait for GD5's merge (its branch is not merged here).
- Per-mark bloom in the renderer (GPU, pixel-proofed) is GD6's open item; GD8 switches it off with the `bloom` rung.

## Wired (2026-12-21)

The hook above is in, under the per-slice grants for `liveResolve.mjs` and `liveLoop.mjs`. `governorCuts.js`, the governor hook and the store are not one-writer files.

- **Law.** `SHED_GARDEN_LAW = 8`, and the live garden law is now 8. Bloom and trails shed under GD6's law, as GD6 already reads `input.gardenShed`. The relax rung runs at law 8+, so a law-7 take ignores it.
- **Governor.**
  - Cut 1.65 sits after travel and before the tier (Choice 4 as recommended). It is opt-in by `gardenShedActive`, so older ladder walks keep the pre-GD8 ladder.
  - The restore entry brings the garden back whole, after travel and before the tier in the reverse walk.
  - `shedSummary` names every GARDEN rung shed.
- **Sensor.** The resolver's `gardenAwake()` reports whether the last resolve moved a GARDEN mark. liveLoop publishes the transitions as `gardenAwake`, the way `dishLifeAwake` works, so no rung is spent on a scene with no garden.
- **Store.** `gardenShedLevel` (clamped by `gardenShedLevelOf`) and `gardenAwake`, both runtime only and never serialized.
- **Input.** liveLoop stamps `input.gardenShed` (null at level 0), so the input log records the shed with the take.
- **Relax.** The resolver keeps the ramp, and a seek counts as no time. It reaches the marks as GD5's `amp.relax`, and rides an OPTIONAL `gardenRelax` snapshot key.
- **Proof.** `gardenShed.selfcheck` H (governor) and I (resolver): the ladder order, the restore, the badge, the sensor, the relax ramp, the snapshot key, and law-7 parity.

Choices for Matt:

1. **The governor steps over the rungs that draw nothing yet.** `GARDEN_SHED_FED` is trails and relax: bloom has no glow pass yet, the weave slot is inert, and wakes and water are not fed. Under pressure the ladder goes travel → GARDEN level 3 (trails) → level 6 (relax) → tier, so it doesn't spend four shed cycles that buy nothing back. The level map is unchanged, and the report names every rung shed. Each rung joins the list when its feature draws.
2. **Relax does not reach a follow-family pose.** That pose reads no amplitude. Oscillators, morph-free, carry it.
