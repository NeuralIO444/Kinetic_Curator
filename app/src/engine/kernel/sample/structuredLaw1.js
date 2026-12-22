// structuredLaw1.js — #2929: the structured modes under layout law 1 (Matt's rulings, Dec 20, 2026). GRID, ABACUS, Z, RAIL, CA.
// Each is a pure function of (seed, index, plate, count), like the law 0 sampler of the same mode, which is untouched.
import { CH, hashU01, hashU32 } from '../rng.js';
import { mkRng } from '../../prng.js';
import { makeSmallCache } from '../cache.js';
import { makeCaField, sampleFieldPoint } from '../field/index.js';
import { writeSampleColumns } from './columns.js';

const point = (ctx, x, y, t) => {
  if (writeSampleColumns(ctx, x, y, t)) return undefined;
  return t === undefined ? { x, y } : { x, y, t };
};
const jittered = ({ rng, jitter }, v) => v + (rng() - 0.5) * jitter;

/** Per-seed structures. Each mode has its own stream, so a deal never shifts a per-item draw. */
const _dealt = makeSmallCache(12);
function dealt(ctx, name, build, extra = '') {
  const { seed, seedOffsets, w, h } = ctx;
  const key = `${name}:${seed >>> 0}:${seedOffsets?.spatial || 0}:${w}:${h}:${extra}`;
  return _dealt.get(key) ?? _dealt.set(key, build(mkRng(hashU32(seed >>> 0, CH.geo, ID[name], seedOffsets)), w, h));
}
/** Hash indices for the deals above, clear of the per-item ones. */
const ID = { abacus: 0x7d0000, layers: 0x7d0001, rails: 0x7d0002 };

/** GRID: a brick pattern. Every other row sits half a cell over, and its last brick wraps to the front. */
export function gridBrick(ctx) {
  const { i, count, w, h } = ctx;
  const cols = Math.ceil(Math.sqrt(count * (w / h)));
  const rows = Math.ceil(count / cols);
  const row = Math.floor(i / cols);
  const x = (((i % cols) + (row % 2 ? 0 : 0.5)) / cols) * w;
  return point(ctx, jittered(ctx, x + w / cols / 4), jittered(ctx, ((row + 0.5) / rows) * h));
}

/** ABACUS: beads touch, and slide along their wire in groups. The slack of a wire is dealt into the gaps between groups. */
const WIRES = 8;
const BEAD_FILL = 0.62; // share of a wire its beads cover
export function abacusSlid(ctx) {
  const { i, count, w, h, rng } = ctx;
  const beads = Math.ceil(count / WIRES);
  const wires = dealt(
    ctx,
    'abacus',
    (deal) =>
      Array.from({ length: WIRES }, () => {
        const groups = Math.min(beads, 2 + Math.floor(deal() * 3));
        const cuts = Array.from({ length: groups - 1 }, () => 1 + Math.floor(deal() * (beads - 1))).sort(
          (a, b) => a - b,
        );
        const gaps = Array.from({ length: groups + 1 }, () => 0.1 + deal() ** 2);
        const all = gaps.reduce((a, b) => a + b, 0);
        let slid = 0;
        const slack = gaps.map((g) => (slid += (g / all) * (1 - BEAD_FILL)));
        return { cuts, slack };
      }),
    beads,
  );
  const row = i % WIRES;
  const bead = Math.floor(i / WIRES);
  const { cuts, slack } = wires[row];
  const group = cuts.filter((c) => bead >= c).length;
  const x = (slack[group] + ((bead + 0.5) / beads) * BEAD_FILL) * w;
  return point(ctx, x, ((row + 0.5) / WIRES) * h + (rng() - 0.5) * 4);
}

/** Z: five bands, some thick and some thin. A thick band takes more marks, though not as many more as it is thicker. */
const BANDS = 5;
const SEAM = 0.045; // the empty space between two bands, as a share of the plate
export function layersUneven(ctx) {
  const { i, w, rng, seed, seedOffsets } = ctx;
  const bands = dealt(ctx, 'layers', (deal, _w, h) => {
    const thin = 0.25;
    const size = Array.from({ length: BANDS }, (_, k) => (k % 2 ? thin * deal() : 1 + deal() * 1.4));
    for (let k = BANDS - 1; k > 0; k--) {
      const j = Math.floor(deal() * (k + 1));
      [size[k], size[j]] = [size[j], size[k]];
    }
    const all = size.reduce((a, b) => a + b, 0);
    const marks = size.map((s) => Math.sqrt(s));
    const allMarks = marks.reduce((a, b) => a + b, 0);
    let top = 0;
    let upTo = 0;
    return size.map((s, k) => {
      const tall = (s / all) * (1 - SEAM * BANDS) * h;
      const band = { top: top + (SEAM * h) / 2, tall };
      top += tall + SEAM * h;
      upTo += marks[k] / allMarks;
      return { ...band, upTo };
    });
  });
  const u = hashU01(seed, CH.geo, 0x7e0000 + i, seedOffsets);
  const k = Math.max(
    0,
    bands.findIndex((b) => u < b.upTo),
  );
  const band = bands[k];
  const x = rng() * w;
  const y = band.top + band.tall * rng();
  return point(ctx, x, jittered(ctx, y), k / (BANDS - 1)); // one colour a band
}

/** RAIL: six rails at one angle per seed, each running edge to edge. */
const RAILS = 6;
const RAIL_ANGLES = [0, 18, 32, 58, 90, 122, 148, 162]; // degrees; 90 is the upright rail of law 0
export function railsAngled(ctx) {
  const { i, count } = ctx;
  const rails = dealt(ctx, 'rails', (deal, w, h) => {
    const a = (RAIL_ANGLES[Math.floor(deal() * RAIL_ANGLES.length)] * Math.PI) / 180;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    const reach = (Math.abs(dy) * w + Math.abs(dx) * h) / 2; // the plate's half width, seen along the rails
    const out = [];
    for (let k = 0; k < RAILS; k++) {
      const off = (((k + 0.5) / RAILS) * 2 - 1) * reach;
      const cx = w / 2 - dy * off;
      const cy = h / 2 + dx * off;
      // where the rail enters and leaves the plate
      const ends = [
        [dx, cx, w],
        [dy, cy, h],
      ].filter(([d]) => Math.abs(d) > 1e-6);
      const from = Math.max(...ends.map(([d, c, size]) => Math.min(-c / d, (size - c) / d)));
      const to = Math.min(...ends.map(([d, c, size]) => Math.max(-c / d, (size - c) / d)));
      out.push({ x: cx + dx * from, y: cy + dy * from, dx, dy, long: Math.max(0, to - from) });
    }
    const all = out.reduce((s, r) => s + r.long, 0);
    let upTo = 0;
    return out.map((r) => ({ ...r, from: upTo / all, upTo: (upTo += r.long) / all }));
  });
  const u = (i + 0.5) / count; // a rail gets marks by its length, so a short corner rail is not crowded
  const r = rails.find((q) => u < q.upTo) ?? rails[RAILS - 1];
  const t = (u - r.from) / (r.upTo - r.from);
  return point(ctx, jittered(ctx, r.x + r.dx * r.long * t), jittered(ctx, r.y + r.dy * r.long * t), t);
}

/** CA: the marks stand where the automaton is dead, so the living cells read as the empty figure. No grid yet: random, as in law 0. */
const _dead = new WeakMap(); // keyed by the grid itself, which is a new array on every step
function deadField(grid) {
  let field = _dead.get(grid);
  if (!field) {
    const alive = makeCaField(grid, { softness: 1 });
    field = { kind: 'ca-dead', sample: (x, y) => (1 - alive.sample(x, y)) ** 3 }; // cubed, so the figure keeps its edge
    _dead.set(grid, field);
  }
  return field;
}
export function caInverted(ctx) {
  const { i, w, h, rng, caGrid, seed, seedOffsets, scratch } = ctx;
  if (!caGrid) return point(ctx, rng() * w, rng() * h);
  const p = sampleFieldPoint(deadField(caGrid), seed, i, { channel: 'ca', seedOffsets, scratch });
  return point(ctx, jittered(ctx, p.x * w), jittered(ctx, p.y * h));
}
