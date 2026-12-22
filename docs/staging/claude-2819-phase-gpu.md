# BC7 (#2819), PR 2 of 2: a stage that runs for days does not stutter

Spec: `docs/design/beat-clock-spec.md` §3.4, and Matt's ruling of 2026-12-21 on #2819. **Live as clock law 5.**

## What changed

- The shader used to divide the clock in float32 seconds by each kineme's period. A week in, those seconds have 62 ms steps, so marks jerk.
  Under law 5 the CPU works out each phase in double and sends only the phase: a third row of the kineme table (one number per slot, one for a
  stack's second member), and a phase per mark for ROTATE spins. Break-up triggers go up as seconds from now.
- The scene contract says so with `kinemeOrigins: true`, only under law 5 and only when a kineme plays. Older takes have no key, send zeros in
  row 2, and draw as they did.
- `LIVE_CLOCK_LAW` 5. Takes and projects write `clockLaw: 5`; older stamps load and replay as recorded.

## One difference from the ruling

The ruling gave ROTATE spins a new 4-byte instance attribute. The quad shader already uses all sixteen attributes WebGL2 guarantees, so the
phase rides the empty fourth float of the impact-deform attribute, from its own small buffer. That is 16 bytes a mark, sent only on frames where a
ROTATE spin plays, and nothing otherwise.

## Proof

- `gl/kinemeParity.selfcheck.mjs`, on the real WebGL2 renderer: all nine kineme kinds, 23 cases. With CPU phases the picture is the CPU
  reference's, at the same times and again a week later. The raw clock a week in is up to 800 texels off. A stack's second member is covered too.
- `gl/kinemePhase.selfcheck.mjs`: the numbers through the real packer, and the contract key under law 5 only.

## Behaviour

On a normal session nothing looks different: the two ways agree to a rounding. The change shows only after many hours.
