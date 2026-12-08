# Casting C8 (#2603) — per-chapter cast stock (data)

Branch `agent2/2603-casting-c8`, stacked on `agent2/2604-casting-c9` (PR #2687). **Do not merge until Matt says yes to the values below** (issue acceptance). Matt ruled the house default on #2603 (2026-12-07): count 1–5, room 0.2–0.6, no style lean; chapter style weight 2, Voice +1.

## What changed
- `data/castChapter.js`: `CHAPTER_CAST_STOCK` — one `{ style, countRange, roomRange }` per styled Nash Book chapter. `castForChapter` deals the entry; a chapter without one (Now: no style, the whole library) deals the house default. Data only; no behaviour beyond what C7 already reads.
- `castChapter` selfcheck: every chapter id deals a cast; entries valid against `CAST_MAX` and 0..1 room; `style` equals the chapter's own Canon style; one entry per styled chapter.

## Choices for Matt — every value (count range · room range · style)
| Chapter | Count | Room | Style |
|---|---|---|---|
| Marks | 2–6 | 0.15–0.50 | marks |
| Engraving | 1–4 | 0.30–0.70 | engraved |
| Bauhaus | 2–5 | 0.25–0.60 | bauhaus |
| Swiss | 1–3 | 0.45–0.80 | swiss |
| Op Art | 2–6 | 0.15–0.45 | op |
| Japan | 1–3 | 0.40–0.80 | japanese |
| Memphis | 3–8 | 0.10–0.40 | memphis |
| Grunge | 3–9 | 0.05–0.35 | grunge |
| Now | 1–5 | 0.20–0.60 | none (house default) |

Reading: Swiss / Japan tight count and high room; Memphis / Grunge wide count and little room.

## Not done
No screenshots (no GL capture). CAST off is untouched; the golden placement hash is not re-blessed. The style lean is still not consumed by `castStage`'s pick (C7 gap).
