# HYPE_Processing v2.1.0 against KC-1 (2026-12-22)

Matt asked for a review of Joshua Davis's December 2026 HYPE release, to loot what is new and update what KC-1 already took.
Only the colour field is built. The rest of this note proposes; it orders nothing.

- **Post:** https://praystation.substack.com/p/biggest-code-push-in-11-years-hype
- **Code read:** `hype/HYPE_Processing` at `94341f3` (2026-12-11): the changelog, the behaviour, colorist and layout classes, and a sample of
  the 285 examples. Nothing from it was run.
- **License:** BSD 3-Clause. Ideas are free to use. Copied code would need its copyright notice kept, and the HYPE name may not be used to
  endorse KC-1. No HYPE code is copied here.

## What the release is

Mostly a tidy-up. Every behaviour can now be stepped by hand and read (`run()`, then `cur()`), every layout and colorist shares one
interface, and the examples were rebuilt. KC-1's movers are already pure functions of the beat, so that headline change gives us nothing.
The value is in the classes KC-1 never took.

## Already in KC-1

| HYPE | KC-1 today | Update needed? |
|---|---|---|
| HOscillator | GARDEN oscillators (`engine/gardenOscillate.mjs`), kineme drivers | **Yes, later:** HYPE stacks waves (see 2 below) |
| HFollow, HTween to points | GARDEN follow (`gardenFollow.mjs`) and layout morphs (`gardenMorph.mjs`) | No |
| HSwarm, HAttractor, HParticles | Flocks, attractors and seek / flee, trails | No |
| HCanvas with no clear | ACCUM | No |
| Grid, circle, polar, packing layouts | GRID, RAD, PHI / PHYLLO, PACK | No. PACK already nests largest-first with real sizes |
| HPixelColorist, HColorLightness | The PICTURE pattern: a photo sets size, turn and colour per cell | No |
| HColorPool, HGroupColorPool | Palettes and the deal | No |

Two bugs HYPE fixed or documents were checked here. A listener that removes itself while running made HYPE skip the next one; KC-1's event bus
walks a `Set`, which is safe. HYPE's noise is a mirror image around zero; `engine/noise.js` wraps negative positions and is not.

## 1. Built: the colour field

HColorField puts colour points on the stage, and a mark is coloured by where it stands. No KC-1 colour shift read position:
BAND goes by a mark's order, ZONE and SPLIT by its index. The new shift `colorfield` deals three seeded points, each holding one palette colour.
Marks near a point take its colour, and the pools dissolve into each other.

It differs from HYPE on purpose: HYPE blends toward the point, which makes colours the palette does not hold. Here the falloff is a chance, so
every mark keeps a real palette colour. Code: `engine/kernel/color/colorField.js`. Picture: `docs/captures-hype-colorfield/sheet.png`.

## 2. Worth doing next, in this order

1. **Magnetic field (HMagneticField).** A few poles on the stage, and every mark turns to line up with them, like iron filings. KC-1 has
   magnets that pull, none that *turn* marks. It is the strongest look in the release. It changes rotation in `engine/placement.js`, which the
   layout PRs #2968 to #2974 have open, so it waits for them.
2. **Stacked waves for GARDEN (HOscillator amplifiers, reducers, clipping).** One slow wave swells another, or a wave is cut flat so marks rest
   at the top. GARDEN's ruling G3 already allows stacks, but a `kc-behave/1` record holds one wave. Belongs to the Garden lane, after #2846.
3. **Noise that loops (HNoiseLoop).** Reading noise round a circle returns exactly to its start. Loop capture hides its cut with a one-second
   dissolve today; motion that truly loops would not need one. It touches the live loop, so it also waits for #2846.
4. **Proximity swell (HProximity).** Marks near the pointer grow and spring back. Small, but performer touch on pools is parked by G19.

## 3. Skipped

3D (HBox, HSphere, HSphereLayout, HOrbiter3D): KC-1 is a flat stage. HTimer and HRandomTrigger: the beat clock and seeded deals do this,
and an unseeded trigger would break replay. HScreenshot, HSprite, HText and the drawable setters: KC-1 has its own.

## 4. Against the second report (Matt sent it 2026-12-22)

Another agent reviewed the post and the changelog. Its items L1 to L12, checked here against KC-1's code and HYPE's source:

| Item | Verdict | Why |
|---|---|---|
| L1 Fibonacci spiral for PHYLLO (its top pick) | **Already here** | PHI and PHYLLO use the golden angle now (`kernel/sample/registry.js`). HYPE's is the same angle wrapped on a 3D sphere. What #2931 still needs is the slow drift and the named angles, and those wait for a clock in `gl/liveResolve.mjs` |
| L2 Noise-wobbled ring for ORBIT / RAD | **Skip** | #2969 already deals ORBIT per seed. RAD was just put back to clear rings after wobbling read as scatter. HYPE's ring also does not close: its noise runs on past the first point |
| L3 One queryable field | **Half here** | The force seam (`docs/design/one-force-seam.md`), the field contract and the obstacle force already sample by position. What is missing is a field that *turns* marks, which is item 1 in section 2 |
| L4 Steppable behaviours | **Already here, stronger** | Motion Core sources are pure functions of time, so they can be scrubbed and replayed. A `run()` that advances a stored step cannot |
| L5 Waypoint tweens | **Agree, later** | GARDEN's paths are fixed shapes and nothing travels through a list of points. Right home: Sleight on the play timeline (#2868) |
| L6 Colour field | **Agree, built** | Its two conditions hold: only palette colours, and tag bindings (#2416) still win. No Look changes by itself |
| L7 Current colour pool | **Not now** | A record for a season's palette family. No issue asks for it |
| L8 Safe self-removal | **Checked, no bug found** | The event bus walks a `Set`; no in-loop removal found among the engine's list splices |
| L9 Output clipping | **Agree, smaller** | Speed and amplitude caps exist. Clipping matters as a *shape* (a wave cut flat), so it belongs with the stacked waves in section 2 |
| L10 Points inside a shape | **Agree, parked** | A real gap this review had missed. It is a layout, so it waits for the layout PRs and for an issue |
| L11 Transparent layer export | **Agree, minor** | No request yet |
| L12 Noise offset | **Partly** | The offset only un-mirrors the noise. The loop comes from walking a circle, which is item 3 in section 2 |

It did not list the stacked waves (HOscillator amplifiers and reducers), because they are old HYPE features and not in the changelog. Its do-not-loot list is
right, with one note: colour from a photo already ships in the PICTURE pattern, and it stays inside the palette.
