// roomGlyphs.mjs — #3077 (phase P4 of #3023; spec docs/design/escher-interlock-persona-spec-2026-12-22.md §10):
// Pure 56x13 dot-grid glyph field pattern tables for THE ROOM's four compact director seats.
//
// No faces, no likenesses — asterisk-bloom / gear figures in the terminal TUI spinner family:
//   - cover      one small bloom alone in a mostly empty strip, slow turn
//   - overlap    three blooms at different phases, overlapping and breathing
//   - interlock  a row of small gear-asterisks, neighbours counter-rotating so spokes mesh
//   - seat-open  one dim dot at center, slow pulse (rendered vacancy)
//
// States are motion qualities, not expressions: BURN = faster/tighter spin, FLOW = full breath,
// LAID OUT / none = near-still and dim. Pure, deterministic, zero DOM imports.

/** Approved dot-grid dimensions (spec §10). */
export const GLYPH_COLS = 56;
export const GLYPH_ROWS = 13;

/** The four seats in THE ROOM's directors row, left → right. */
export const ROOM_SEATS = Object.freeze(['cover', 'overlap', 'interlock', 'seat-open']);

/**
 * Map a director state word to motion qualities (speed, density, alpha, motion flag).
 * BURN = faster & tighter; FLOW = full breath; LAID OUT / none = still & dim; OPEN = a dim slow blink.
 */
export function glyphMotionFor(stateCode) {
  const code = typeof stateCode === 'string' ? stateCode.toUpperCase() : 'NONE';
  switch (code) {
    case 'BURN':
    case 'CUT':
    case 'BLOOM':
      return Object.freeze({ speed: 2.2, density: 1.25, alpha: 1.0, motion: 'turning' });
    case 'UGLY':
    case 'SIFT':
      return Object.freeze({ speed: 1.6, density: 1.15, alpha: 0.9, motion: 'turning' });
    case 'STUCK':
      return Object.freeze({ speed: 0.15, density: 0.75, alpha: 0.6, motion: 'turning' });
    case 'FLOW':
      return Object.freeze({ speed: 1.0, density: 1.0, alpha: 0.95, motion: 'turning' });
    case 'FITTING':
    case 'MORPHING':
    case 'TENDING':
      return Object.freeze({ speed: 0.9, density: 0.95, alpha: 0.92, motion: 'turning' });
    case 'NOD':
    case 'SEEDLING':
    case 'PEAK':
      return Object.freeze({ speed: 1.2, density: 1.05, alpha: 0.95, motion: 'turning' });
    case 'VIBE':
    case 'BUILD':
    case 'FADE':
      return Object.freeze({ speed: 0.45, density: 0.85, alpha: 0.85, motion: 'turning' });
    case 'RELAX':
      return Object.freeze({ speed: 0.25, density: 0.65, alpha: 0.65, motion: 'turning' });
    case 'OPEN':
    case 'VACANT':
      // Matt, 2026-12-24 (#3077): "Keep it open" — a dim blinking dot until a future persona earns the seat.
      return Object.freeze({ speed: 0.5, density: 0.4, alpha: 0.35, motion: 'turning' });
    case 'LAID OUT':
    case 'AWAY':
    case 'NONE':
    case '—':
    default:
      return Object.freeze({ speed: 0, density: 0.55, alpha: 0.42, motion: 'still' });
  }
}

function addBloom(grid, cx, cy, radius, arms, angle, intensity, density) {
  const rMax = Math.max(1.5, radius * (0.75 + 0.25 * density));
  const minX = Math.max(0, Math.floor(cx - rMax - 1));
  const maxX = Math.min(GLYPH_COLS - 1, Math.ceil(cx + rMax + 1));
  const minY = Math.max(0, Math.floor(cy - rMax - 1));
  const maxY = Math.min(GLYPH_ROWS - 1, Math.ceil(cy + rMax + 1));
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const dx = x - cx;
      const dy = (y - cy) * 1.15;
      const dist = Math.hypot(dx, dy);
      if (dist > rMax) continue;
      let v = 0;
      if (dist < 1.1) {
        v = 1.0;
      } else {
        const theta = Math.atan2(dy, dx) - angle;
        const spoke = Math.pow(Math.max(0, Math.cos(theta * arms)), 6);
        const radial = Math.max(0, 1 - dist / rMax);
        v = spoke * radial * (0.65 + 0.35 * density);
      }
      const idx = y * GLYPH_COLS + x;
      grid[idx] = Math.min(1, grid[idx] + v * intensity);
    }
  }
}

/**
 * Sample a 56x13 dot-grid brightness buffer (`Float32Array`, values in 0..1) for
 * one director seat at `phase` (radians). Pure and deterministic.
 */
export function sampleGlyphStrip(seat, { phase = 0, stateCode = null, seed = 1 } = {}) {
  const grid = new Float32Array(GLYPH_COLS * GLYPH_ROWS);
  const q = glyphMotionFor(stateCode);
  const p = Number.isFinite(phase) ? phase : 0;
  const s = ((Number(seed) | 0) & 0xffff) * 0.0001;
  const midY = (GLYPH_ROWS - 1) / 2;

  if (seat === 'cover') {
    // One small bloom alone in a mostly empty strip, slow turn.
    addBloom(grid, GLYPH_COLS * 0.5, midY, 4.6, 6, p * 0.6 + s * 6.28, q.alpha, q.density);
    return grid;
  }

  if (seat === 'overlap') {
    // Three blooms at different phases, overlapping and breathing; seed offsets their base phase.
    const breath = 0.85 + 0.15 * Math.sin(p * 1.2 + s * 10);
    const base = s * Math.PI * 2;
    addBloom(grid, GLYPH_COLS * 0.34, midY - 0.5, 4.8 * breath, 6, p + base, q.alpha * 0.85, q.density);
    addBloom(grid, GLYPH_COLS * 0.5, midY + 0.4, 5.2 * breath, 5, -p * 0.85 + base * 1.7 + 1.1, q.alpha, q.density);
    addBloom(
      grid,
      GLYPH_COLS * 0.66,
      midY - 0.4,
      4.6 * breath,
      6,
      p * 1.15 + base * 2.3 + 2.2,
      q.alpha * 0.85,
      q.density,
    );
    return grid;
  }

  if (seat === 'interlock') {
    // Row of five small gear-asterisks, neighbours counter-rotating so spokes mesh.
    const count = 5;
    const span = 34;
    const startX = (GLYPH_COLS - span) / 2;
    for (let i = 0; i < count; i += 1) {
      const cx = startX + (i * span) / (count - 1);
      const dir = i % 2 === 0 ? 1 : -1;
      const offset = i % 2 === 0 ? 0 : Math.PI / 6;
      addBloom(grid, cx, midY, 3.8, 6, dir * p + offset, q.alpha, q.density);
    }
    return grid;
  }

  // seat-open: one dim dot at center, slow pulse/blink.
  const blink = 0.3 + 0.45 * (0.5 + 0.5 * Math.sin(p * 0.7));
  const cx = Math.floor(GLYPH_COLS / 2);
  const cy = Math.floor(midY);
  grid[cy * GLYPH_COLS + cx] = blink;
  grid[cy * GLYPH_COLS + cx - 1] = blink * 0.45;
  grid[cy * GLYPH_COLS + cx + 1] = blink * 0.45;
  return grid;
}
