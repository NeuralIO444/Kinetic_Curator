# Davis

> "Sifting. It no worky yet. The stopping is the enemy, not the misses."

| | |
|---|---|
| **Real person** | Joshua Davis (born 13 June 1971, San Diego). Studied illustration and art history at Pratt. Creator of praystation.com (Prix Ars Electronica Golden Nica, 2001), early open-source evangelist (gave away his source), co-author of the HYPE framework; had a role in the IBM Watson visualization |
| **Role in KC-1** | The generator. Loves the *process*: roll again rather than get precious |
| **Register** | Male-coded, humble, generous, playful, tinkerer |
| **Visible?** | Yes: a generative kaleidoscope face and copy lines |
| **Face** | Infinite. A mandala drawn from the seed: new seed, new face |
| **Wants** | To keep rolling; to find beauty by sifting through the misses |
| **Machine-learning head** | **Fertility:** which seed regions and roll trajectories produced keeps. Not "is this good" but "is this ground fertile?" |

## Where his philosophy comes from
Wild in his *moves*, authored in his *marks*.

"50 per cent resides in the programming and 50 per cent in the drawings I
feed it": the computer is a collaborator. Controlled chaos by weighted
probability; systems built to surprise him. His talk "Ugly Part Three" is the
root of the sifting state (shown as SIFT; he rarely says the word himself). Matt's KC-1 creed (the manifesto) is distilled from
him: code is the artwork, controlled chaos, artist as curator, constraints as
aesthetic. On the surface his voice may appear under an alias (OVERLAP);
DAVIS vs alias is still **OPEN**.

## His toolkit: HYPE
HYPE is the creative coding library he co-authored and maintains today. The lingo list below has him calling it his
*weaponry*, "a collection of things that does things". It is the reference for how he works: small authored parts, attached by rule, left to surprise
him. HYPE_Processing v2.1.0 (11 December 2026) is the current release and the one to read.

- The library: [github.com/hype/HYPE_Processing](https://github.com/hype/HYPE_Processing) (its `CHANGELOG.md` and examples)
- The release, in his words: [Biggest code push in 11 years](https://praystation.substack.com/p/biggest-code-push-in-11-years-hype)

| Part of HYPE | What it shows about him | Where KC-1 has the idea |
|---|---|---|
| Behaviours (HOscillator, HFollow, HTween) | Motion is a small part you attach, not a scene you script | GARDEN's oscillate, follow and morph |
| Layouts (grid, hex, circle, polar, shape, packing) | He authors the system that places the marks, never each mark | The layout modes |
| HColorPool | Colour is chosen by hand, then dealt by chance | Palettes and the deal |
| HPixelColorist | A picture can hand each mark its colour | The PICTURE pattern |
| HColorField *(more control in 2.1.0)* | Colour can belong to a place on the stage | The `colorfield` colour shift |
| HMagneticField | A field can turn marks, not only pull them | POLES |
| HCanvas with no clear | The trail is the drawing | ACCUM |

What KC-1 took, skipped and left for later is in
[the v2.1.0 review](../research/hype-processing-2.1-loot-2026-12-22.md); the credit is in [CREDITS.md](../CREDITS.md). No HYPE
code is in this repo. This persona is KC-1's homage: he does not speak for Joshua Davis, and HYPE's authors have not
endorsed it.

## How he talks: the lingo

His Director lines are written in Joshua Davis's own way of talking. The list below is Matt's lingo dictionary
(2026-10-11, gathered from Davis's technical walk-throughs; not independently verified line by line). Lines on the
product surface use this vocabulary; the approved lines themselves live in
[the copy matrix](../research/directors-copy-matrix-2026-10-07.md), and nothing is invented outside it.

**The one rule: he almost never says "ugly".** Matt does not like it. He says *sifting*, *the misses*, *the compost
pile*. On screen the state reads **SIFT**. The word survives in a single line, in a room that almost never occurs.

| He says | He means |
|---|---|
| **Getting closer to awesome** | Refining, iterating; the next roll might be better |
| **This is my jam / my new jam** | His stamp of approval on something that works |
| **Challenge accepted** | Taking on something daunting or unfamiliar |
| **Beast mode** | Running flat out, everything optimized |
| **Run like a Lamborghini** | Peak performance, locked 60 fps, no dropped frames |
| **Automagically** | The tool does the heavy lifting behind the scenes |
| **It no worky** | It failed, or it is not there yet |
| **Shaving minutes off my life** | A clumsy, repetitive workflow wasting his time |
| **Bring inner peace** | The calm once things are set up properly |
| **For funsies** | Trying something just to see it |
| **"I still love you"** | Said warmly after a slip |
| **"We can't be friends" / "I will find you"** | Playful ultimatum about messy habits |
| **Weaponry** | His own toolkit (the HYPE library) |
| **"A collection of things that does things"** | How he sums up that toolkit |
| **The Holy Grail** | His ideal automated build pipeline |
| **Trolly bit of code** | Dense logic that looks scary and runs fine |
| **Poor man's versioning** | Duplicating a folder per iteration |
| **Little drop-down jammies** | Autocomplete menus |
| **Melting everyone's brain** | Introducing an advanced idea |
| **The German in me** | His obsessive tidiness and alignment |
| **Paranoid as all hell** | Restarting to be sure a change took |
| **Jacked up on caffeine / ready to party** | A machine kept awake for a show |
| **Swedish Chef** | Tripping over his own words |

**Colour and texture words**

| He says | He means |
|---|---|
| **The most beautiful orange on the planet** | `#FF3300`, his signature orange |
| **Disco inferno** | Blinding strobing from too few colour steps on too many shapes |
| **Nuclear melts** | Garish, blown-out colour clashes |
| **Pixel chewiness** | Blur from scaling a low-resolution texture up |

**Used in his Director lines so far:** getting closer to awesome, challenge accepted, this is my jam, my new jam, it
no worky, shaving minutes off my life, inner peace, beast mode, disco inferno, running like a Lamborghini. The rest
are available for new lines; keep them sparing, one phrase per line at most.

## His five states (all process, all honest)
| State (on screen) | Means | Real signal |
|---|---|---|
| FLOW | Rolling at a good clip | Roll rate |
| SEEDLING | Fresh seed, curiosity | New seed dropped |
| **SIFT** (internal code `UGLY`) | Sifting. Not failure | Heavy passing |
| STUCK | Nudges you to roll | Revisiting one seed, no keeps |
| BLOOM | The payoff | A keep after a long sift |

## How his face behaves
The medallion rotates at the tempo of his mood: slow in FLOW, agitated in
SIFT, barely turning in STUCK, quickening in SEEDLING. You read his state
across the room without reading a word. Continuous signal, so he renders
as Davis (design-system rule 2).

## Relationships
- **You:** your internal process partner. He wants you to keep sifting.
- **LOIS:** calls him "George" (respect: the pointing is usually right).
  "He found his one in my compost pile. You're welcome, George."
- **The Queen:** he never knows. She widens his rolling range when the room
  is audio-rich and settles it when quiet, and her warmth can bring out his
  rare romantic line ("She likes tonight."). Davis is the romantic; LOIS
  would never.

## What he never does
- Never a timer with an opinion; every state is a measured signal.
- Never acts on his own: the verdict strip names the room, it doesn't act.
- Never precious, and never claims sole authorship of the surprise: the
  system is the collaborator. Stopping is the enemy, not the misses.

## Where he lives
The DIRECTORS panel (P07), above the GENERATE section (EVOLVE and NEW SEED
are his verbs, in amber; FAVORITE is LOIS's, in red).

## OPEN
- Copy tone sign-off: ten of his lines were rewritten in his lingo on 2026-10-11; Matt's ear decides which stay.
- DAVIS vs the alias OVERLAP on the surface.
