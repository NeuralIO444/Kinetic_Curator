# POOL takes its ink and paper from the palette

Closes #2796.

POOL is the CHIAROSCURO dial that pools ink in a mark's shadow and paper on its highlight. Its two colors were fixed: a warm brown and a cream. On a cold palette it pushed the shadows brown whatever the Look.

With FILM on, both now come from the palette on stage:

- **Ink**: the darkest swatch, the color the contact shadow uses too.
- **Paper**: the lightest swatch, a quarter of the way to white (Matt, 2026-12-23: "Lightest color, warmed toward white").

FILM off is unchanged to the bit, and so is any stage with POOL at 0. The scene contract carries the two colors only with FILM on and POOL up, so every other contract hash stands.

## What to know

- No new take field, as the issue rules: a take recorded with FILM on and POOL up replays with its palette's colors, not the old brown.
- The resolve's `u_fake` wrap (issue step 4) is left alone. Nothing in the app turns it on and its highlight half is already retired under FILM; it would add two uniforms to every frame for a path nobody sees.
- Picking a palette goes through the existing dissolve. A voice MIX blends swatches one by one, where the darkest one can change between two frames, so two swatches that are nearly as dark (or as light) share: the color glides from one to the other, the same live, in a take and when a MIX is interrupted. At rest that touches a few palettes slightly, for example the paper on LATENT DRIFT.
