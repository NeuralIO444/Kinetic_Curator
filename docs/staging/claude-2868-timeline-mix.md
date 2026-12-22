# #2868: the play timeline has its own transitions

Matt, 2026-12-22, on a card: "Keep the glide, add the timeline". This replaces ruling 1 of 2026-12-16, which took the glide off the live stage. The rest of the rulings stand.

- **Live stage: unchanged.** Marks still glide to a new board at the live MIX.
- **Play timeline.** While a take plays, every board change glides at one MIX, 2 seconds until it is set, whatever MIX it was performed with. Colour changes run at the same MIX. The take strip has the MIX and a colour button: TAKE (the mode it was recorded in), FADE, WASH or INJECT for the whole take. WASH also sends the glide out from the centre as a wave.
- **Older takes play exactly as recorded** (ruling 2 of 2026-12-18) and show neither control. New takes carry `sleight: 1` on their inputs. It changes nothing live, and a take still verifies against its own recording.
- **Same take, same MIX, same frames**, also after a seek into the middle of a glide.
- The motion law's floor still binds: nothing glides shorter than a beat or 0.75 s, so the control starts there.

Built from the plan and checks on `agent2/2868-sleight-play-timeline`, without its new motion law, its live pixel dissolve or its board key, which only the replaced ruling needed.

## Choice for Matt

The MIX and the colour button are for the session. They are not saved with a take.
