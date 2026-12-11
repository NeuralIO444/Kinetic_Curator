# GARDEN: the teamLab × Joshua Davis motion system (spec)

Status: **spec**, 2026-12-11. Matt's rulings are in §1. Nothing here is built. Issues are filed `queue:todo` with a model label; Matt moves them to `queue:now`.

GARDEN is a collaboration: **teamLab owns the world** (time, light, flow, lifecycles, the motion law) and **Davis owns the moves** — a HYPE-style behaviour library that acts inside that world and always obeys its law. Real names stay in code and docs; on stage it is GARDEN.

Depends on: the beat clock (`docs/design/beat-clock-spec.md`, BC2) and the teamLab motion law (#2718, TL1). Couples to teamLab slices 2–7 (#2719–#2724) where they exist; each coupling is a no-op until its slice lands.

## 1. Rulings (Matt, 2026-12-11)

| # | Question | Ruling |
|---|---|---|
| G1 | What is the collaboration? | **teamLab world, Davis moves.** |
| G2 | Behaviour families? | **Oscillators, follow, layout morphs.** (Triggers are not a family; the QUEEN's taps, G19, are the trigger.) |
| G3 | How wild may Davis get? | **Wild in shape, slow in time.** Stacks, big amplitudes and complex paths are fine; every period ≥ 1 beat; speeds stay under the motion law's ceilings. |
| G4 | What do behaviours attach to? | **Pools by style or role**: all marks of one Canon style, or one cast role (lead, supporting, ground). Phase spreads across the pool by position, so it ripples. |
| G5 | How does the world bend the moves? | **Lifecycle scales amplitude** (growing small, bloomed full, decaying slows and settles before it scatters); **waves set the phase** (a wave from stage centre re-phases each pool as it passes); **flow carries the moves** (motion rides on the current). |
| G6 | Do moves change the world? | **Moves leave trails** (`kc-trail/1`, fading slowly) and **moves stir the water**. |
| G7 | Who conducts? | **DAVIS deals, the band shapes.** DAVIS picks behaviours per pool on phrase boundaries; the QUEEN sets their note values; LOIS can damp one per phrase; a lock wins. |
| G8 | The record? | **A new record, `kc-behave/1`**, using the same registered drivers and evaluator as gaits. Canon records; visible to and choosable by every system under the integration law (#2466, #2709). |
| G9 | How does it ship? | **On by default.** |
| G10 | What may a layout morph move? | **The whole stage**, heroes included. |
| G11 | Type in a morph? | **Type morphs fully**: letters and lines may scatter into the layout like any other mark. (A deliberate exception to the poem system's ownership: moving is allowed, dealing type is still not.) |
| G12 | When must it come home? | **Every phrase ends home**: out on the downbeat, hold, back so the poem reads again by the next phrase. At most one morph per 4 phrases. |
| G13 | Square and saw waves? | **Rounded edges**: every edge eased over at least ⅛ beat. No one-frame jump. |
| G14 | Follow targets? | **The pool's leader** (the pool's hero or first mark, wandering on a slow path) and **each mark's own home** (a spring back to its layout home). |
| G15 | Follow engine? | **Analytic, on the beat**: pure functions of beat time and seed, like gaits. Free to replay, scrub and still-render. |
| G16 | The wake loop? | **A pool's wake only pushes other pools**, never its own members. |
| G17 | Which water? | **The vortex water** (`gl/vortex.mjs` via the wet-frame service). The QUEEN owns its strength. |
| G18 | Shed order? | **Water first, moves last**: motion bloom → trails → wakes → water carry (field freezes, pools keep oscillating) → amplitudes relax to the drift floor. |
| G19 | Touch? | **Auto-tap first**: the QUEEN taps pools on the beat. Performer touch is added later as a second source, after Matt has tuned the auto-tap. |
| G20 | QUEEN tap pattern? | **Accents, rotating pools**: one tap per accent (bar downbeats plus strong audio hits), one pool at a time in rotation; the tap lands on the pool's leader, amplitude swells and the phase ripples outward, settling over a few beats. |
| G21 | Look? | **Davis marks, teamLab light**: marks stay crisp flat vector shapes; moving marks gain bloom and trails; still marks stay flat. |
| G22 | Across a set (SET dial on)? | **Seasons shape the garden**: early sparse small oscillators; middle opens follow and layout morphs; late amplitudes fall, trails linger, the stage settles. DAVIS deals within each season's palette. |
| G23 | SET off (the default)? | **Endless middle**: the full palette at middle-season amounts, cycling gently by phrase. |
| G24 | Who judges? | **TASTE judges, LOIS acts**: TASTE scores motion clutter and hierarchy per phrase; a failing phrase hands LOIS one damp (−25% amplitude on the busiest pool), recovering when clean — the gait M6 damp shape. |
| G25 | Gait + GARDEN on one wearer? | **GARDEN moves the whole wearer, the gait animates its parts.** One composition point: Motion Core. |
| G26 | UI? | **None.** No BUILD row, no panel; DEV readouts only. |
| G27 | Old projects? | **GARDEN is on for them too.** Only old takes replay as recorded. |
| G28 | How do you stop it? | **Tell the band**: a room command ("still") makes DAVIS stand the pools down for a phrase. |

Standing laws that still hold: the Look changes only by Matt's hand; the square-corner law; one-writer files take one PR at a time; taste values get modest defaults listed as "Choices for Matt" in the PR, merge if clean.

## 2. The record: `kc-behave/1`

```
{ kind: 'kc-behave/1', id, family: 'oscillate' | 'follow' | 'morph',
  targets: { x, y, rot, scale, hue, alpha },   // amounts per channel (oscillate)
  wave: 'sine' | 'triangle' | 'square' | 'saw', edgeBeats: ≥ 0.125,
  periodBeats: ≥ 1, spread: { by: 'centre-distance' | 'index', beats },
  follow?: { leaderPath, lagBeats, homeSpring },
  morph?: { layout: 'grid' | 'circle' | 'spiral' | 'scatter', outBeats, holdBeats, backBeats } }
```

- Sanitizer, content id, a door and a bank, as `engine/gait.js` does for `kc-gait/1`.
- Evaluated through the registered kineme drivers where a channel already has one; new channels register as Motion Core sources (`garden:oscillate`, `garden:follow`, `garden:morph`). Motion Core is law for new movers.
- Every draw is seeded on a registered string channel (`garden`). No clock, no `Math.random`.
- **Pools** are derived each frame from the stage (Canon style, cast role); a pool's id is stable so locks and the take log can name it.

## 3. On stage

- The resolver evaluates GARDEN after placement and before the contract, as a per-mark pose delta composed through Motion Core (`composePose`); gaits compose inside it (G25).
- The take stamps a `garden` law version beside `clockLaw` and `motionLaw`. Absent in a take = off (replays as recorded). Projects carry nothing: GARDEN is on for every project (G9, G27).
- Amplitude multipliers, in order: lifecycle stage (TL3, #2720) → season (TL7, #2724) → LOIS damp → QUEEN tap swell → governor relax.
- Phase: the pool's spread plus the last wave from stage centre (TL5, #2722) to pass each mark.
- Position: the oscillator/follow/morph delta plus the vortex water's carry at the mark (read one frame behind). A pool's own wake is masked out of its carry (G16).
- The motion law's speed ceilings (TL1.3) clamp the summed velocity.

## 4. Phases (one PR each)

| Phase | Model | What | Depends on |
|---|---|---|---|
| **GD0** | sonnet | `kc-behave/1`: record, sanitizer, id, door/bank, Canon records per style, pool derivation, `garden` take stamp. Nothing on stage reads it. | BC1 |
| **GD1** | opus | Oscillators on stage: Motion Core source, rounded-edge waves (G13), periods ≥ 1 beat, centre-distance spread, gait composition (G25). DAVIS deals per pool on phrase boundaries; QUEEN sets note values; lock wins. On by default. | GD0, BC2, TL1.3 |
| **GD2** | opus | Follow: analytic leader path + follower lag + home spring (G14, G15). | GD1 |
| **GD3** | opus | Layout morphs: grid / circle / spiral / scatter over the whole stage, type letters included (G10, G11); out-and-back in one phrase, max one per 4 phrases (G12). | GD1 |
| **GD4** | sonnet | QUEEN auto-tap (G19, G20). | GD1 |
| **GD5** | sonnet | World couplings: centre waves re-phase pools (TL5), vortex water carries pools (GARDEN becomes a wet-frame consumer), wakes push only other pools (G16, G17), lifecycle scales amplitude (TL3). Each coupling is a no-op until its slice lands. | GD1 |
| **GD6** | sonnet | Trails and motion bloom: moving members draw `kc-trail/1` (TL4); moving marks gain bloom (TL2, G21). | GD1, TL2, TL4 |
| **GD7** | sonnet | Judge, seasons, still: TASTE motion score → LOIS damp (G24); SET seasons and endless middle (G22, G23); the room's "still" command (G28). TASTE features join the next batched version bump. | GD1, TL7 |
| **GD8** | haiku | Governor shed rungs in the ruled order (G18), each reported, never silent. | GD5, GD6 |

**Done when:** a default stage (any project, SET off) shows pools rippling out from the centre on the beat, carried by the water and leaving trails; a v0 take replays byte-identical; the governor sheds in the ruled order; "still" stands the garden down for a phrase.

## 5. Not in scope

- Performer touch on pools (after the auto-tap is tuned, G19).
- Triggers as a behaviour family (G2).
- A GARDEN UI (G26).
- CULTURE bodies as GARDEN members — follows the CULTURE takeover.
