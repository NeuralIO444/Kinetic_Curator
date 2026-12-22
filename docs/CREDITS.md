# Credits

## HYPE

Kinetic Curator owes a real debt to **HYPE**, the creative coding framework by **Joshua Davis, James Cruz, Benjamin Fox and
Christopher Tino**, with work from its wider community of contributors. Joshua Davis maintains it today.

- Site: [hypeframework.io](http://www.hypeframework.io)
- Code: [github.com/hype/HYPE_Processing](https://github.com/hype/HYPE_Processing)
- The v2.1.0 release, in his words: [Biggest code push in 11 years](https://praystation.substack.com/p/biggest-code-push-in-11-years-hype)

If you like what this instrument does, go and make something with HYPE.

### What HYPE inspired here

| In Kinetic Curator | The idea in HYPE |
|---|---|
| ACCUM: marks build up on a surface that is never wiped (`docs/ACCUM.md`) | The canvas that is drawn on every frame and not cleared |
| GARDEN's oscillate, follow and morph behaviours (`docs/design/garden-spec.md`) | A library of small behaviours attached to objects: HOscillator, HFollow, HTween |
| CULTURE's drives (`app/src/engine/cultureMotion.mjs`) | The same: reusable behaviours, attached by name |
| Palette breath (`app/src/data/canon/motion.js`) | The colour oscillator |
| The flock mode called HYPE | Its name, in homage |
| The `colorfield` colour shift (`app/src/engine/kernel/color/colorField.js`) | HColorField, with HProximity's falloff |
| POLES (`app/src/engine/kernel/field/poleField.js`) | HMagneticField |
| Six Looks: LODESTONE, WINDROW, COMPASS BLOOM, PIGMENT POOLS, DYE MAP, SPRING TIDE | Built on the two above |

### License, and what this credit does not say

HYPE_Processing is Copyright (c) 2013-2015 Joshua Davis, James Cruz, Benjamin Fox, Christopher Tino, under the BSD 3-Clause
license. **No HYPE code is included in this repository.** The ideas above were rebuilt from scratch for a different engine, and any
faults are ours. If HYPE code is ever copied in, its copyright notice and license must come with it.

Kinetic Curator is an independent project. It is not affiliated with HYPE or its authors, and they have not endorsed it. That includes
the DAVIS persona, which is this project's own homage and does not speak for Joshua Davis.
