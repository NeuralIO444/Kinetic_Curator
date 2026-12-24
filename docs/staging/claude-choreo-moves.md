# CHOREO step 5, first half: big moves share the stage, and layouts slide as moves

Refs #3060.

- `askMove(id, { by })`: a persona's big move. All personas share one every 16 bars of the music, counted in
  `engine/choreo/score.mjs`; an ask inside them returns false. LOIS clearing the stage asks there too (`takeBigMove`). The
  artist's own asks are not counted.
- `engine/choreo/places.mjs`: `ring` and `wave` take the whole stage into another layout and home. The trip bends along a
  gentle arc, big marks go last, and it takes six bars at least. The limit on a mark's motion holds around the place it has.
  A mark's target follows from where it stands and how the others are spread, so nothing jumps when a layout moves.
- DAVIS asks for them (Matt: "Yes, both"): on his turn in the garden he goes round grove, ring and wave, one a turn, from a
  start the seed picks (`moveOf`, `curator/gardenGods.mjs`). LOIS still answers a grove from across the stage.
- In the API: `__KC_UI__.choreo.move('ring', { beats: 32 })`.

QA: run that line on GRID with about 60 marks. The marks gather on a ring, stand, and return to the very same places.
