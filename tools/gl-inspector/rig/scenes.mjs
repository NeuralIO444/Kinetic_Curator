// scenes.mjs — the capture rig's named scenes. Each is a recipe in the bench's pinned
// format (bench/pinnedScene.mjs — applied by the same bridge writes, verified by the
// same readback) plus what the capture needs: how many still frames, which element to
// bring into view, and a condition that must hold at capture time or the capture is
// refused.

/**
 * The #2606 close-out capture (CAST on, one cast dealt, counts visible), owed at phone
 * width.
 *
 * The factory scene, pinned explicitly (seed, layout, palette, assets — the values a
 * factory boot has), plus ONE house construct on stage: the factory scene has no hero
 * (no construct, creature or beast tile), and with no hero the cast resolver deals no
 * cast at all — CAST on reads 0 on every row (engine/castLive.js: castForLayer returns
 * null without a hero-role asset). The construct rides the keep record's asset list,
 * the same shelf.load write the bench uses; user:cn-51f4920b is one of the 66 house
 * constructs (a SWISS construct, data/assets/index.js ASSETS_CONSTRUCTS) — any would do,
 * this one is the first. CAST is then flipped on through build.cast (#2792) in the
 * same task as the still, so the loop's deal-on-enable deals exactly one cast.
 */
export const CAST_ON = Object.freeze({
  name: 'cast-on',
  issue: 2606,
  // Beside the #2606 close-out originals (desktop-2-on.png, phone-2-on.png).
  outDir: 'docs/captures-2606-cast-list',
  recipe: Object.freeze({
    id: 'cast-on',
    layoutMode: 'fibonacci',
    paletteId: 'praystation',
    seed: 2709429025,
    count: 240,
    dishLife: false,
    dishFluid: false,
    evolve: false,
    assets: Object.freeze([
      'org_blob_01',
      'rad_rings_01',
      'stamp_glyph_01',
      'rad_orbit_01',
      'creature',
      'user:cn-51f4920b',
    ]),
    cast: true,
  }),
  // 300 warm-up + 90 fixed-step frames (6.5 s at 1/60). Measured 2026-12-11, two fresh loads
  // of the stage alone, full resolution, on the bake-wait build (#2803): warmup 0 → 150,367
  // pixels differ (the recall's crossfade lands at different points); 150 → 14,579 (max 38);
  // 300 → 0. The dealt heroes ease in over one beat, well inside the 90.
  frames: 90,
  warmup: 300,
  // The Cast list rows — LEAD · HEROES · TYPE · CONSTRUCTS · CREATURES · BEASTS · MARKS.
  focus: '[data-testid="cast-list"]',
  /** Page-side: the counts the Cast list shows, read from its own rendered rows. */
  expectInPage() {
    const rows = {};
    for (const el of document.querySelectorAll('[data-testid="cast-list"] [data-count]')) {
      const row = el.closest('[data-row]');
      if (row) rows[row.dataset.row] = Number(el.dataset.count);
    }
    const base = window.__KC_UI__.read('build.cast-list');
    const v = base && base.values ? base.values : {};
    const cast = v['module:curator/castTasteLive.js#getCastBase'];
    const heroes = cast
      ? Object.values(cast).reduce((n, l) => n + ((l && l.cast && l.cast.heroes) || []).length, 0)
      : 0;
    const ok = rows.lead >= 1 && rows.heroes >= 1 && rows.marks >= 1 && heroes >= 1;
    return {
      ok,
      rows,
      bridgeHeroes: heroes,
      why: ok ? null : `cast rows ${JSON.stringify(rows)}, bridge heroes ${heroes}`,
    };
  },
});

export const SCENES = Object.freeze({ [CAST_ON.name]: CAST_ON });
