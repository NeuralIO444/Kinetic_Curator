// disturbanceStage.mjs — PATTERN × dish, slice 2a (#1796): the ledger on the stage.
//
// Spec: docs/design/pattern-dish-spec-2026-11-29.md. Slice 1 built the ledger law (disturbance.mjs). This is the
// resolver's holder for it: one ledger per visible PATTERN track, its tile grid taken from that track's own geometry
// (patternTileGrid), pressed each frame by the shared contact grid's density field, healed at the track's mode rate,
// and reset at every phrase wrap (the input's phraseWrapGen).
//
// The ledger is GROUND state in screen space: a tile is the square of the stage it covers at this mode and density,
// not a particular drawn motif (a FIELD that pans moves its motifs over the ground; the ground keeps the dent).
//
// Lifecycle rules (the gaitBreak / figureBirths stage idiom):
//   - A ledger is born on a track's first frame, clean, at the frame's wrap generation.
//   - A track whose mode, density or stage size changes its tile grid gets a fresh, clean ledger (the old tiles no
//     longer exist).
//   - A track that leaves the stack (hidden, deleted, no longer PATTERN) drops its ledger.
//   - snapshot() carries only ledgers holding some disturbance; null when none does — so every session with clean
//     ground snapshots exactly as before, and a restored absent ledger is reborn clean (equivalent: a clean ledger has
//     no state but its wrap generation, which the next frame stamps).
//
// Pure apart from its own Maps: no DOM, no clock, no store. Replay: a function of the frame inputs it is stepped with.
import {
  createPatternDisturbance,
  createPress,
  addDensityPress,
  addHandPress,
  stepPatternDisturbance,
  meanDisturbance,
} from './disturbance.mjs';
import { glyphGrid, FIELD_DEFAULT_DENSITY, QUILT_DEFAULT_DENSITY, GLYPH_DEFAULT_DENSITY } from './engine.js';
import { tidesCols } from './tides.js';
import { rewriteCols } from './rewrite.js';
import { blocksCols } from './blocks.js';
import { pictureCols } from './picture.js';

/**
 * #1796 slice 4 — the hand's press weight. The stage's hand today is the performer's pointer / touch (the input's
 * `attractor`, recorded in takes); a full-weight hand would flatten a tile in half a second of hovering, so it presses
 * at this share. MediaPipe finger painting (#2153) lands on the same door when it arrives.
 */
export const HAND_PRESS_WEIGHT = 0.35;

/** The input's attractor as hand press points (normalized), or null when there is no hand on the stage. */
export function handPoints(attractor, W, H) {
  if (!attractor || !Number.isFinite(attractor.x) || !Number.isFinite(attractor.y) || !(W > 0) || !(H > 0)) return null;
  return [{ x: attractor.x / W, y: attractor.y / H, weight: HAND_PRESS_WEIGHT }];
}

/** Ledger grids are capped at this many tiles across / down (the cost ceiling; the densest modes sit under it). */
export const LEDGER_MAX_TILES = 64;

const clampTiles = (n) => Math.min(LEDGER_MAX_TILES, Math.max(1, n | 0));

/**
 * The ledger's tile grid for a pattern block on a W × H stage — the same column count the raster builds
 * (patternSource.buildGrid), rows by the square tile's height. GLYPH keeps its own poster grid.
 * Returns null for a block with no mode or a degenerate stage.
 */
export function patternTileGrid(pattern, W, H) {
  if (!pattern || typeof pattern.mode !== 'string' || !(W > 0) || !(H > 0)) return null;
  const d = Number(pattern.density);
  const mode = pattern.mode;
  if (mode === 'GLYPH') {
    const g = glyphGrid(d || GLYPH_DEFAULT_DENSITY);
    return { cols: clampTiles(g.cols), rows: clampTiles(g.rows) };
  }
  let cols;
  if (mode === 'TIDES') cols = tidesCols(d);
  else if (mode === 'REWRITE') cols = rewriteCols(d);
  else if (mode === 'BLOCKS') cols = blocksCols(d);
  else if (mode === 'PICTURE') cols = pictureCols(d);
  else if (mode === 'FIELD') cols = Math.round(d || FIELD_DEFAULT_DENSITY);
  else cols = Math.round(d || QUILT_DEFAULT_DENSITY);
  cols = clampTiles(cols);
  return { cols, rows: clampTiles(Math.ceil(H / (W / cols))) };
}

/** Validate a stage snapshot without applying it (the resolver's fail-closed phase 1). Absent = valid. */
export function checkPatternDisturbanceSnapshot(snap) {
  if (snap === undefined || snap === null) return true;
  if (typeof snap !== 'object' || snap.v !== 1 || !Array.isArray(snap.tracks)) return false;
  return snap.tracks.every(
    (r) =>
      r &&
      r.id != null &&
      Number.isInteger(r.cols) &&
      Number.isInteger(r.rows) &&
      r.cols >= 1 &&
      r.rows >= 1 &&
      r.cols <= LEDGER_MAX_TILES &&
      r.rows <= LEDGER_MAX_TILES &&
      r.gridKey === `${r.cols}x${r.rows}` &&
      Number.isInteger(r.wrapGen) &&
      Array.isArray(r.level) &&
      r.level.length === r.cols * r.rows &&
      r.level.every((v) => Number.isFinite(v) && v >= 0 && v <= 1),
  );
}

let published = null;

/** The resolver's per-frame publication (gl/liveResolve.mjs): the stage readout, or null with no PATTERN track. */
export function publishPatternDisturbance(readout) {
  published = readout && readout.length ? readout : null;
}

/** The latest published readout: [{ id, mode, cols, rows, mean, max }] or null. For DEV/telemetry readers. */
export function getPatternDisturbance() {
  return published;
}

export function createPatternDisturbanceStage() {
  /** layerId → { ledger, mode, gridKey } */
  const tracks = new Map();
  let lastReadout = null;

  /**
   * Step every PATTERN track on stage this frame.
   * @param patterns  [{ id, pattern }] the frame's visible PATTERN tracks, in stack order
   * @param density   the frame's contact-density field (engine/dishDensity.mjs; the empty field when no pass ran)
   * @param W, H      the stage size the density field's coordinates are in
   * @param dtSec     the frame's dt (input.dtSec)
   * @param wrapGen   the frame's phrase wrap generation (input.phraseWrapGen)
   * @param hand      #1796 slice 4: hand press points [{x, y, weight}] in normalized stage coordinates, or null
   */
  function step(patterns, density, W, H, dtSec, wrapGen, hand = null) {
    const seen = new Set();
    const gen = wrapGen | 0;
    let press = null;
    for (const p of Array.isArray(patterns) ? patterns : []) {
      if (!p || p.id == null) continue;
      const grid = patternTileGrid(p.pattern, W, H);
      if (!grid) continue;
      seen.add(p.id);
      const gridKey = `${grid.cols}x${grid.rows}`;
      let t = tracks.get(p.id);
      if (!t || t.gridKey !== gridKey) {
        t = { ledger: createPatternDisturbance(grid.cols, grid.rows, gen), gridKey, mode: p.pattern.mode };
        tracks.set(p.id, t);
      }
      t.mode = p.pattern.mode;
      // one press buffer per grid shape this frame; tracks of one shape read the same ground
      if (!press || press.key !== gridKey) {
        press = { key: gridKey, buf: createPress(t.ledger) };
        addDensityPress(press.buf, grid.cols, grid.rows, density, W, H);
        if (hand) addHandPress(press.buf, grid.cols, grid.rows, hand); // one door: the hand dents like anything else
      }
      stepPatternDisturbance(t.ledger, press.buf, dtSec, t.mode, gen);
    }
    // keep the Map in this frame's stack order (dropping tracks that left), so the snapshot and readout order is a
    // function of the frame, never of when a ledger was (re)born — a restored session snapshots identically.
    const ordered = [...seen];
    const keys = [...tracks.keys()];
    if (keys.length !== ordered.length || keys.some((k, i) => k !== ordered[i])) {
      const kept = new Map(ordered.map((id) => [id, tracks.get(id)]));
      tracks.clear();
      for (const [id, t] of kept) tracks.set(id, t);
    }
    lastReadout = null;
  }

  /** Every track's ledger, in stack order (read-only by contract). */
  function ledgers() {
    return [...tracks.values()].map((t) => t.ledger);
  }

  /** A track's ledger (read-only by contract), or null. */
  function ledgerFor(layerId) {
    const t = tracks.get(layerId);
    return t ? t.ledger : null;
  }

  /** The DEV/telemetry readout: [{ id, mode, cols, rows, mean, max }] for the tracks on stage. Cached per step. */
  function readout() {
    if (lastReadout) return lastReadout;
    lastReadout = [...tracks.entries()].map(([id, t]) => {
      let max = 0;
      for (const v of t.ledger.level) if (v > max) max = v;
      return { id, mode: t.mode, cols: t.ledger.cols, rows: t.ledger.rows, mean: meanDisturbance(t.ledger), max };
    });
    return lastReadout;
  }

  function snapshot() {
    const out = [];
    for (const [id, t] of tracks) {
      if (!t.ledger.level.some((v) => v > 0)) continue;
      out.push({
        id,
        mode: t.mode,
        gridKey: t.gridKey,
        cols: t.ledger.cols,
        rows: t.ledger.rows,
        wrapGen: t.ledger.wrapGen,
        level: Array.from(t.ledger.level),
      });
    }
    return out.length ? { v: 1, tracks: out } : null;
  }

  const check = checkPatternDisturbanceSnapshot;

  function restore(snap) {
    tracks.clear();
    lastReadout = null;
    if (!snap || !check(snap)) return;
    for (const r of snap.tracks) {
      const ledger = createPatternDisturbance(r.cols, r.rows, r.wrapGen | 0);
      ledger.level.set(r.level);
      tracks.set(r.id, { ledger, gridKey: r.gridKey, mode: r.mode });
    }
  }

  function reset() {
    tracks.clear();
    lastReadout = null;
  }

  return {
    step,
    ledgers,
    ledgerFor,
    readout,
    snapshot,
    check,
    restore,
    reset,
    get size() {
      return tracks.size;
    },
  };
}
