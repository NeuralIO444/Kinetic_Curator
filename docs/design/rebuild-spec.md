# Rebuilds — library marks rebuilt from simple shapes (`kc-rebuild/1`)

Status: spec. Ruling: Matt, 2026-11-30 22:30 PT, on #2617 (epic). Evidence: the stage reachability audit,
`docs/design/stage-reachability-audit-2026-11-30.md` §3, and the prototype in `studio/assetRebuild/`.

## 0. Rulings

1. **A new record kind, `kc-rebuild/1`,** one per library mark: the mark's own recipe in a **shared kit** of simple
   parametric pieces. Not a construct.
2. **The deal is unchanged.** A rebuild is baked to the same tile id the original draws; pools, weights, Looks, Voices,
   kits and saved projects never name a rebuild.
3. **The break-up gets real pieces.** Where the field/gait breaks a library mark up, it releases the rebuild's pieces
   (the one-system ruling, 2026-11-16: a mark *is* its pieces).
4. **Constructs keep their rulings** — dealt, one Canon style, 12–16 pieces, uniform scale (#2108/#2202). Rebuilds do
   not count as constructs and are never dealt as constructs.

## 1. What the prototype showed (audit §3)

Kit: **dot, ring, oval, ovalRing, block, frame, bar, tri**. 158 complex library marks (4+ drawn shapes):
129 rebuild at IoU ≥ 0.97, 18 at 0.90–0.97, 11 at 0.75–0.90, none below. Median 16 pieces; 72 need more than 16
(curvy fills → triangles, curves → bar chains). Gaps: dashes on lines/paths, thin slivers, `<text>` stamps
(type, out of scope).

## 2. The record

```js
{
  kind: 'kc-rebuild/1',
  of: 'hae_radiolarian_01',      // the library asset id it rebuilds (one rebuild per id)
  iou: 0.981,                     // the bake's own fidelity score, alpha IoU at 128 px
  pieces: [                       // 1–64, in draw order, 100-unit box
    { k: 'dot',   x, y, r, ink },
    { k: 'ring',  x, y, r, w, ink },
    { k: 'oval',  x, y, rx, ry, rot, ink },
    { k: 'ovalRing', x, y, rx, ry, rot, w, ink },
    { k: 'block', x, y, w, h, rot, rr?, ink },
    { k: 'frame', x, y, w, h, rot, sw, rr?, ink },
    { k: 'bar',   x1, y1, x2, y2, w, cap, ink },
    { k: 'tri',   p: [x1, y1, x2, y2, x3, y3], ink },
    // B2 adds: 'petal' (filled two-arc lens), 'arc' (stroked circular arc)
  ],
}
```

`ink` is `'ink' | 'accent'` or a literal colour (rare); `o` (opacity) optional. Stroke widths are absolute in the
100 box — never scaled by a piece transform. `sanitizeRebuild(raw)` is the door: unknown kinds dropped, finite
numbers only, 1–64 pieces, `of` must name a library asset.

## 3. The bake (build time, not run time)

A Node step (`studio/assetRebuild/` → `app/scripts/bakeRebuilds.mjs`) decomposes every library mark with 4+ drawn
shapes, scores it, and writes `app/src/data/rebuilds/*.json` only for marks at **IoU ≥ 0.90** (a gate, Choice for
Matt). Marks under the gate stay drawings and have no rebuild. Deterministic output; a selfcheck re-scores a sample
and fails if a committed record drifts. Simple marks (1–3 shapes) need no rebuild — they already are pieces.

## 4. The break-up

The gait/field break-up (gait M4, `engine/gaitStage` / the fragment channel) asks for a mark's pieces. Today a
library mark has none, so it moves whole. With a rebuild, the break-up releases its pieces (each a kit primitive at
its own transform), they ride the field, and they reassemble when it leaves. Pieces count against the shared piece
cap (the creature/construct cap). At rest the mark draws as its tile — byte-identical.

## 5. Phases

| # | Issue | Slice | Model | Depends |
|---|---|---|---|---|
| B0 | #2629 | `kc-rebuild/1` record + `sanitizeRebuild` + kit renderer (pieces → SVG fragment), pure | haiku | — |
| B1 | #2630 | Port the decomposer into the app tree (pure module), with the IoU scorer behind a dev-only dependency | sonnet | B0 |
| B2 | #2631 | Kit additions: `petal`, `arc`; dashes on lines and paths — cut piece counts and the dashed gap | sonnet | B1 |
| B3 | #2632 | The bake: script + committed `data/rebuilds/*.json` at the 0.90 gate + drift selfcheck | sonnet | B1 (B2 optional) |
| B4 | #2633 | Break-up reads rebuild pieces (gait M4 / fragment channel), shared piece cap, rest = tile | sonnet (Opus builds) | B3 |

House rules for every slice: one PR per issue, CI green, a selfcheck per behaviour, literal `Closes #N`, default
behaviour byte-identical (nothing changes on stage until B4, and at rest after it), builder and QA on different
models, Matt merges.
