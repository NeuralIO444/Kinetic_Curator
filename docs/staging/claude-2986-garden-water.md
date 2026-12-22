# #2986: GARDEN's marks drift with the wet paint, and a take replays it

GD5 built the water carry and left it unfed, because the vortex field is not on a take. The take does not need the field: it needs what the carry reads from it.

- **What is recorded.** Ten times a second the loop reads the water at each GARDEN mark, after the field's step, and the next inputs carry `gardenWater: { gain, at: { mark: [u, v] } }`. The carry reads only that, so a take replays its own water. About 1.5 KB per reading on a stage of 80 marks, before the take is packed.
- **When.** While ACCUM is on and WETNESS is up. GARDEN never steps the field on its own, so it costs nothing on a dry stage and no extra field step on a wet one. Off, the input has no key.
- **Own wake.** The four largest pools are tagged, so a pool is not pushed by its own wake (one extra solve each). The rest shed untagged wakes.
- **Governor.** The wakes and water rungs now do something, so on a wet stage it stops at each. A dry stage steps over them as before (`gardenShedFedFor`).
- **Garden law 10.** While wiring this I found that the trails' look back over a beat (four extra poses per mark, every frame) overwrote each mark's coupling state. The carry could never build up, and the lifecycle's amplitude ease and the speed ceiling thought every frame was a beat long, so an amplitude could jump. From law 10 a look back only reads. Takes stamped 9 or older keep the old behaviour, checked.

## Measured

Resolver and vortex together, 80 marks, 15 seconds, WETNESS 0.8: the marks nearest a wake drift 30 to 42 px (the bound is 6% of the short side), the middle mark 0 to 19 px. In the check, the water adds at most 2.6 px in any one frame.

In the running app (software GL, governor held off) the stamp is on the input with ACCUM and WETNESS up.

## Choice for Matt

The feel values are GD5's: 30 steps of flow, at most 6% of the short side, eased over a beat.
