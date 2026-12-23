// Asset index — combines all parts into a single export
import { ASSETS_PART1 } from './assets-organic-geo.js';
import { ASSETS_PART2 } from './assets-line-floral.js';
import { ASSETS_PART3 } from './assets-stamp-radial.js';
import { ASSETS_PART4 } from './assets-experimental.js';
import { ASSETS_PART5 } from './assets-haeckel.js';
import { ASSETS_MICRO } from './assets-micro-hud.js';
import { ASSETS_LETTERS } from './assets-letterforms.js';
import { ASSETS_KANA } from './assets-kana.js';
import { ASSETS_KANJI } from './assets-kanji.js';
import { ASSETS_LATIN } from './assets-latin.js';
import { ASSETS_SERIF } from './assets-serif.js';
import { ASSETS_ORNAMENTS } from './assets-ornaments.js';
import { ASSETS_PLATE } from './assets-plate.js';
import { ASSETS_WEAR } from './assets-wear.js';
import { ASSETS_BITMAP } from './assets-bitmap.js';
import { ASSETS_REDRAWN, REDRAWN, RETIRED_IDS } from './assets-redrawn.js'; // the asset library plan, step 7
import { ASSETS_RISO } from './assets-riso.js';
import { ASSETS_PIXEL } from './assets-pixel-glyphs.js';
import { ASSETS_MARKS } from './assets-marks.js';
import { houseConstructSet } from '../../engine/constructHouse.js'; // #2108: the construct house set
import { BAKED_REGIONS } from './regions.generated.js'; // #1432: region mattes (#725) baked for the library

/** The catalogue as authored, before the baked mattes are attached (what the bake reads). */
export const ASSETS_AUTHORED = [
  ...ASSETS_PART1,
  ...ASSETS_PART2,
  ...ASSETS_PART3,
  ...ASSETS_PART4,
  ...ASSETS_PART5,
  ...ASSETS_MICRO,
  ...ASSETS_LETTERS,
  ...ASSETS_PIXEL,
  ...ASSETS_MARKS, // #1854 — the Marks chapter pool, authored content (BOOK S1b)
];

// #1432 — every built-in carries `regions` + `regionSlots`, the exact shape overlay.js validates for user imports. An
// asset with no baked entry is the very same object as before (no empty keys). #1434 — entries for the families the
// table names also carry `regionKinemes` (the family-default assignments; see data/regionDefaults.js).
// #1694 slice 2 — the creature citizen: ONE pool entry standing for both live creature families (the
// field-formed moths and the dish creature; Matt's ruling, #1694 Q4 — family is a tile OPTION on this
// entry, not a second entry). It is a citizen of the pool, not a mark: the resolver never places it
// (liveResolve excludes it from the placeable pool by id, before the pool signature is computed), it
// carries no baked regions (it is appended AFTER the region bake, and ASSETS_AUTHORED — what the bake
// reads — never sees it), and its tile art is the moth body's own pod glyph. Its behaviour binds to the
// S1 spawn machinery through the generic citizen maps (enabledAssets / assetWeightOverrides /
// assetStill / assetOptions) — see curator/creatureCitizen.js. The `options` declaration is the
// generic tile-option mechanism: any record may declare options; the panel renders a cycle chip per
// option and the store cycles it (cycleAssetOption), with no per-asset branches anywhere.
const CREATURE_CITIZEN = {
  id: 'creature',
  category: 'creature',
  tags: ['creature', 'moth', 'dish'],
  weight: 'medium',
  density: 'medium',
  scale: [0.5, 1.2],
  rotate: 'free',
  svg: `<ellipse cx="50" cy="50" rx="20" ry="42" fill="var(--ink)"/><line x1="50" y1="10" x2="50" y2="90" stroke="var(--accent)" stroke-width="2"/><circle cx="50" cy="35" r="3" fill="var(--accent)"/><circle cx="50" cy="50" r="3" fill="var(--accent)"/><circle cx="50" cy="65" r="3" fill="var(--accent)"/>`,
  options: [{ key: 'family', choices: ['both', 'moth', 'dish'], default: 'both' }],
};

// #2108 (constructs slice 5b) — the 66 house constructs ride the same road in, on the same terms: derived at load
// from the authored library and the fixed house seeds (engine/constructHouse.js) — catalogue members, never
// authored content, excluded by id on every dealing surface. Nothing deals them yet; the gate that lifts that
// exclusion is the next slice, so every existing roll, deal and take stays as it was.
const authoredById = new Map(ASSETS_AUTHORED.map((a) => [a.id, a]));
const HOUSE_CONSTRUCTS = houseConstructSet((id) => authoredById.get(id));
export const ASSETS_CONSTRUCTS = HOUSE_CONSTRUCTS.tiles;
/** #2327 — the house constructs' records by pool tile id: the stage deals a construct as pieces from its record. */
export const HOUSE_CONSTRUCT_RECORDS = HOUSE_CONSTRUCTS.byTile;

// The redraws are dealt like authored marks, but the constructs never see them, so nothing that was built from the old drawings
// changes. The marks they stand in for stay in the catalogue, undealt.
const redrawnById = new Map(ASSETS_REDRAWN.map((a) => [a.id, a]));
const withRegions = (a) => (BAKED_REGIONS[a.id] ? { ...a, ...BAKED_REGIONS[a.id] } : a);

export const ASSETS = [
  // A redraw sits right behind the mark it stands in for, so a deal (which skips the old one) finds it in the same place.
  ...ASSETS_AUTHORED.flatMap((a) => (REDRAWN[a.id] ? [a, redrawnById.get(REDRAWN[a.id])] : [a])).map(withRegions),
  // #1982 (FIELD stamps slice 1) — the kana stamps ride the citizen's road in:
  // catalogue members (the census measures them, the stage atlas resolves
  // them) but NOT authored content — ASSETS_AUTHORED never sees them, so no
  // region/traits bake names them. They are poem-only: the pool panel
  // (panels/assetPoolLogic.js), the chapter decks (data/chapters.js), the
  // KINETIC roll (state/rollPool.mjs) and the placeable pool
  // (gl/liveResolve.mjs) exclude them by id, and only the FIELD director
  // deals them, as Teijo's native script in Japanese-context rooms.
  ...ASSETS_KANA,
  // #1998 (FIELD stamps slice 2) — the curated kanji stamps ride the same
  // road in, on the same terms: catalogue members, never authored content,
  // excluded by id on every dealing surface, dealt only by the FIELD
  // director inside Teijo's native face.
  ...ASSETS_KANJI,
  // #2002 (FIELD stamps slice 3) — the Latin growth rides the same road in,
  // on the same terms: Anton lowercase + punctuation, the PT Serif face and
  // the plate-break ornaments — catalogue members, never authored content,
  // excluded by id on every dealing surface, dealt only by the FIELD
  // director (lowercase/punctuation in the base face, serif under Whittier
  // when the face is called, ornaments only as plate breaks).
  ...ASSETS_LATIN,
  ...ASSETS_SERIF,
  ...ASSETS_ORNAMENTS,
  // #2005 — the plate face rides the same road in, on the same terms:
  // Fraunces instanced for display (scripts/gen-plate.mjs) — catalogue
  // members, never authored content, excluded by id on every dealing
  // surface, dealt only by the FIELD director when it calls a plate
  // (Whittier, the solo room, the room at its stillest).
  ...ASSETS_PLATE,
  // #2010 (RAY GUN P1 · TORN & XEROXED) — the worn letters ride the same road in, on the same terms: torn and
  // xerox variants of the treatable Latin letters (scripts/gen-wear.mjs) — catalogue members, never authored
  // content, excluded by id on every dealing surface, named only by the ray gun's draw (poets/rayGunForm.js).
  ...ASSETS_WEAR,
  // #2008 — the riso icons ride the same road in, on the same terms: composed by
  // the generative grammar (engine/risoGrammar.mjs) from the canonical seed —
  // catalogue members, never authored content, excluded by id on every dealing
  // surface, dealt only by the riso field dealer (engine/risoField.mjs).
  ...ASSETS_RISO,
  ...ASSETS_CONSTRUCTS,
  // Persona Kernel P5 (#2385) — HYBRID's bitmap letters (scripts/gen-bitmap.mjs): catalogue members on the same terms as
  // the worn letters above (poem-only, excluded by id on every dealing surface, named only by HYBRID's bitmap draw).
  // Just before the citizen, which stays last.
  ...ASSETS_BITMAP,
  // The spirals and the hatch that came with the redraws.
  ...ASSETS_REDRAWN.filter((a) => !RETIRED_IDS.includes(a.id.slice(0, -2))).map(withRegions),
  CREATURE_CITIZEN,
];
