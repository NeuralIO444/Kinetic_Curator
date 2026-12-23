# Staging: the persona you pick shapes what WET LAB deals

Branch `claude/persona-wetlab`, on top of the touch and shader hooks. No issue.

Matt, 2026-12-23: "Shape what the lab deals".

## What it does

- **Creatures (KIN and CUR).** The hand is chosen from a deal three times wider. Up to two thirds of it are bodies of the persona's own
  kind (`data/assetStyle.js` styles and tags), the best first. The rest stays as it was dealt.
- **Shapes and constructs (KIN).** With the style pill on ANY, two presses in three deal one of the persona's own styles. Constructs are
  still built only from shapes the artist kept. A style the artist set on the pill stays.
- The strip says who it leans to. A voice and a horn both picked take turns.

| Persona       | Leans to                                      |
| ------------- | --------------------------------------------- |
| LATENT DRIFT  | organic: waves, dots, networks                |
| VORTEX        | organic, op: spirals, waves, rings            |
| GROWN         | organic: blobs, leaves, roots, branches       |
| COMPRESSION   | pixel, techno: grids, dashes                  |
| PROCESS FIELD | op, organic: circles, lines, networks         |
| NEAR GRID     | swiss, op: squares, lines, grids              |
| MONO AXIS     | swiss, techno: lines, polygons, crosses       |
| HARD EDGE     | bauhaus, swiss: triangles, polygons, squares  |
| SPECIMEN      | engraved, organic: organisms, crystals, seeds |
| BLAST         | grunge: print, letters, doodles               |
| SWISS GRIT    | swiss, grunge: print, glyphs, arrows          |
| HYBRID        | memphis, techno: HUD, grids, arrows           |

## What stays the artist's

Nobody picked, or DAVIS or LOIS: every hand is the one the lab always dealt. The persona keeps nothing and banks nothing; KIN landing its
first creature on the lab's stage is as before.

## Not done

The BEAST rung: a beast is a set of measures with no style to lean to.

## Checks

`curator/specialtyLab.selfcheck.mjs` (8, new).
