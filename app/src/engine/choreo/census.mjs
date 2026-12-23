// choreo/census.mjs — every file that can move something, and where it stands with CHOREO (#3060). Data only.
//
// The lock (choreo.selfcheck.mjs) scans the source for code that writes a place or a turn. A file it finds must be here:
//   CHOREO_ITSELF   the framework's own files
//   WAITING         it moves marks on the stage by itself today. `lines` is how many such lines it has: the number may go
//                   down as CHOREO takes the motion over, never up. `step` is the epic's step that brings it in.
//   PARTS           it draws a body, a grid or a picture: it places things, or poses the parts inside one mark, and
//                   never moves a placed mark. A mark's own move wraps these.
// A NEW motion belongs in none of them: it is a mover (choreo/index.mjs) and needs no line here.
const w = (layer, step, lines, what) => Object.freeze({ layer, step, lines, what });

export const CHOREO_ITSELF = Object.freeze(['engine/choreo/index.mjs', 'engine/choreo/moves.mjs', 'engine/motionCore/index.js']);

export const WAITING = Object.freeze({
  'engine/kineme.js': w('breeze', 2, 16, 'DRIFT, BREATH and PULSE, the rhythm patterns, and the transports'),
  'engine/parallaxDrift.js': w('breeze', 2, 3, 'depth drift'),
  'gl/parallax.mjs': w('breeze', 2, 2, 'the depth shift that follows the pointer'),
  'gl/liveResolve.mjs': w('breeze', 2, 4, 'the noise displacement and the life drift, written in the resolver'),
  'gl/liveLoop.mjs': w('beat', 3, 2, 'the breath, the hits and the life sway of the whole picture'),
  'engine/glitch.js': w('beat', 3, 2, 'the glitch jumps'),
  'engine/surge.js': w('beat', 3, 3, 'the surge'),
  'engine/groundNudge.js': w('beat', 3, 2, 'the ground nudge (a force: it reads where the mark stands)'),
  'engine/riftShear.mjs': w('beat', 3, 2, 'the rift (a force: it reads where the mark stands)'),
  'engine/gardenMorph.mjs': w('layout', 4, 1, 'the slide into another layout (old takes; returns as a persona move)'),
  'engine/gardenOscillate.mjs': w('breeze', 1, 1, 'the garden of laws 1 to 11, kept for old takes'),
  'engine/kernel/itemMorph.mjs': w('layout', 4, 2, 'the glide between two layouts'),
  'engine/lifecycleStage.mjs': w('layout', 4, 2, 'marks arriving and leaving'),
  'engine/interlock.mjs': w('layout', 4, 3, 'FIT brings neighbours together'),
  'engine/dishMath.mjs': w('layout', 4, 3, 'the MATH folds of the placement (a force: it reads where the mark stands)'),
  'engine/dishFluidDrift.mjs': w('breeze', 5, 4, 'the water carrying marks (a force: it reads where the mark stands)'),
  'engine/phylloDrift.mjs': w('layout', 5, 2, 'the slow turn of PHYLLO'),
  'engine/totem.mjs': w('layout', 5, 3, 'TOTEM’s placement and its turn'),
  'engine/living.mjs': w('layout', 5, 3, 'LIVING’s crawl'),
  'engine/particles.js': w('layout', 5, 13, 'the swarms'),
  'engine/kernel/worker/stepKernel.js': w('layout', 5, 4, 'the swarms, off the main thread'),
  'gl/swarmSim.mjs': w('layout', 5, 7, 'the swarms, on the graphics card'),
  'engine/markWeather.mjs': w('layout', 5, 3, 'the falling and rising weather marks'),
});

export const PARTS = Object.freeze([
  'curator/censusReport.mjs',
  'engine/beastRoam.js',
  'engine/constructAssembler.js',
  'engine/constructPieces.js',
  'engine/creature.js',
  'engine/creatureRig.js',
  'engine/cultureBeastTrail.mjs',
  'engine/cultureBody.mjs',
  'engine/cultureEcology.mjs',
  'engine/cultureGait.mjs',
  'engine/cultureHand.mjs',
  'engine/cultureWorld.mjs',
  'engine/dishContacts.mjs',
  'engine/dishCreature.js',
  'engine/featherFan.js',
  'engine/gaitBreakup.js',
  'engine/gaitStage.js',
  'engine/hierarchy.js',
  'engine/jansenSolver.js',
  'engine/kernel/field/poleField.js',
  'engine/kernel/replay/replayer.js',
  'engine/kernel/sample/columns.js',
  'engine/kernel/sample/growthSpread.js',
  'engine/lsystem.js',
  'engine/placement.js',
  'engine/risoField.mjs',
  'engine/robot.js',
  'engine/skeleton.js',
  'engine/wingWarp.mjs',
  'gl/dialWeight.mjs',
  'gl/effects/chunks.mjs',
  'gl/effects/mathShaders.mjs',
  'gl/handVortex.mjs',
  'gl/layerEase.mjs',
  'gl/renderer.mjs',
  'gl/shaders.mjs',
]);
