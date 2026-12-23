# Every Look deals constructs again

The redraws of 2026-12-23 (#3059) took 47 old marks out of the deals. Six Canon styles still named some of them for their
constructs, so those styles dealt from fewer shapes, and MARKS, left with one, dealt none on its six Looks. It showed as a
check that failed at random.

A style now deals the redraw in the place of the mark it was drawn from (`engine/constructRules.js` `dealtShapeId`). Older
constructs still load, a shape kept in WET LAB before its redraw stays kept as the redraw, and the house constructs in the
catalog keep the marks they were built from, so no saved project changes.

QA: FIRST WALL or HAND CAVE with an empty shape shelf, press KINETIC. Constructs of moons, hands and tallies join the pool.
