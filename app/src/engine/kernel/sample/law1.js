// law1.js — the samplers of layout law 1 (Matt's layout-mode rulings, Dec 20, 2026), by mode. getSampler takes one of these
// when the scene carries the stamp, and the registry's own sampler otherwise. The keys are LAW_1_MODES (data/layout-modes.js).
import { sampleSpreadGrowth, sampleSpreadBranch } from './growthSpread.js';
import { radialEven, packSofter, cellsUneven, orbitDealt, flowStacked, brushDrunk } from './shapesLaw1.js';
import { gridBrick, abacusSlid, layersUneven, railsAngled, caInverted } from './structuredLaw1.js';
import { stratRelaxed, poissonBreathing, noiseNet } from './scatterLaw1.js';
import { voronoiFine, truchetDense, streamLong } from './textureLaw1.js';
import { phiFilled, phylloFilled, frondGarden } from './stageLaw1.js';

export const LAW_1_SAMPLERS = new Map([
  ['dla', (ctx) => sampleSpreadGrowth(ctx, 'dla')], // #2924
  ['eden', (ctx) => sampleSpreadGrowth(ctx, 'eden')], // #2924
  ['colonize', sampleSpreadBranch], // #2924
  ['radial', radialEven], // #2931, and the five below
  ['circlepack', packSofter],
  ['voronoi-cells', cellsUneven],
  ['orbit', orbitDealt],
  ['flow', flowStacked],
  ['brush', brushDrunk],
  ['grid', gridBrick], // #2929, and the four below
  ['abacus', abacusSlid],
  ['layers', layersUneven],
  ['rails', railsAngled],
  ['ca', caInverted],
  ['stratified', stratRelaxed], // #2930, and the two below. NOISE is laid as a net here and warped in placement.js
  ['noise', noiseNet],
  ['poisson', poissonBreathing],
  ['voronoi', voronoiFine], // #2928, and the two below
  ['truchet', truchetDense],
  ['streamline', streamLong],
  ['fibonacci', phiFilled], // #2926, and the two below
  ['phyllotaxis', phylloFilled],
  ['lsystem', frondGarden],
]);
