// projectWatch.mjs — which store fields make a project dirty. One list, next to the thing it must match.
//
// serializeProject (projectDocument.js) saves a set of store fields. The autosave used to watch only 12 of them, so a
// change to `light`, `mathMacros`, `paletteLocks`, the canvas size, `seedOffsets`, `projectTitle`,
// `assetStill`, `assetAttach`, `autoQuality`, `activeLayerId` or `layerSnapshots` was saved only if some OTHER watched
// field happened to change before the page closed. This list is every field the document reads; projectWatch.selfcheck
// derives it from projectDocument.js, so adding a saved field without watching it fails CI. (#1694 S3 — the creature
// count needs no key of its own here any more: it rides `layoutParams`, already watched wholesale.)
export const PROJECT_STATE_KEYS = Object.freeze([
  'seed',
  'seedOffsets',
  'paletteId',
  'layoutParams',
  'enabledAssets',
  'quality',
  'qualityCeiling', // #2483 — serializeProject reads the ceiling into the document's quality key, so a ceiling change must wake the autosave
  'autoQuality',
  'assetWeightOverrides',
  'projectTitle',
  'paletteOverrides',
  'paletteLocks',
  'customAssets',
  'light',
  'world', // #2104 step 3 — the standing world is saved now, so a landing must wake the autosave like a sun change does
  'assetKineme',
  'regionKinemes',
  'assetTags', // #1942
  'kits', // #1944
  'kitTriad', // #1944
  'assetStill',
  'assetOptions',
  'assetAttach',
  'creatureRecords', // #1849
  'shapeShelf', // #2280
  'constructRecords', // #2108
  'constructLead', // #2108
  'castOn', // Casting C1 (#2596)
  'castHand', // Casting C11 (#2606)
  'cultureDish', // CULTURE Phase 0 — the dish gate is saved (only while on), so flipping it must wake the autosave
  'lifecycle', // teamLab TL3.2 (#2740) — saved only while on, so flipping it must wake the autosave
  'film', // #2794 FILM is saved (only while on), so flipping it must wake the autosave
  'dither', // #2795 is saved (only while 'stbn'), so flipping it must wake the autosave
  'colorMode', // teamLab TL5.2 (#2747) — saved only while WASH / INJECT, so changing it must wake the autosave
  'stageMotion', // CHOREO (#3060) — saved only away from the breeze, so turning it must wake the autosave
  'seasonMinutes', // teamLab TL7.2 (#2750) — saved only while on, so changing it must wake the autosave
  'gaitRecords', // #2328
  'gaitAssignments', // #2329 follow-up — a user lock is saved (doc.gaitLocks); a QUEEN pick only re-saves the same doc
  'audioRoutes',
  'canvasW',
  'canvasH',
  'canvasFps',
  'canvasPresetId',
  'stageMode',
  'midiMap',
  'midiBanks',
  'midiActiveBank',
  'mathMacros',
  'layers',
  'activeLayerId',
  'layerSnapshots',
]);

/** True when any field the document saves changed between two store states (reference inequality, as zustand gives). */
export function projectDirty(state, prev) {
  if (!state || !prev) return false;
  for (const k of PROJECT_STATE_KEYS) if (state[k] !== prev[k]) return true;
  return false;
}
