// roomGlyphs.selfcheck.mjs — #3077 (P4 of #3023): THE ROOM 4-seat re-grid,
// compact letterbox cards, full-width log, and 56x13 dot-grid glyph fields.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GLYPH_COLS, GLYPH_ROWS, ROOM_SEATS, glyphMotionFor, sampleGlyphStrip } from './roomGlyphs.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const rd = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

ok('56x13 dot grid and four seats match spec §8 and §10', () => {
  assert.equal(GLYPH_COLS, 56);
  assert.equal(GLYPH_ROWS, 13);
  assert.deepEqual(ROOM_SEATS, ['cover', 'overlap', 'interlock', 'seat-open']);
});

ok('BURN, FLOW, and LAID OUT map to speed, density, and stillness', () => {
  const burn = glyphMotionFor('BURN');
  const flow = glyphMotionFor('FLOW');
  const laid = glyphMotionFor('LAID OUT');
  assert.ok(burn.speed > flow.speed && flow.speed > laid.speed, 'BURN faster than FLOW faster than LAID OUT');
  assert.ok(burn.density > flow.density && flow.density > laid.density, 'BURN denser than FLOW denser than LAID OUT');
  assert.equal(burn.motion, 'turning');
  assert.equal(flow.motion, 'turning');
  assert.equal(laid.motion, 'still');
  assert.equal(glyphMotionFor('none').motion, 'still');
});

ok(
  'every live director state moves (CUT, BLOOM, UGLY, SIFT, STUCK); the open seat blinks dimly; figures ride the groove',
  () => {
    for (const code of ['CUT', 'BLOOM', 'UGLY', 'SIFT', 'STUCK', 'NOD', 'VIBE', 'SEEDLING', 'TENDING']) {
      assert.equal(glyphMotionFor(code).motion, 'turning', `${code} is a moving state, never frozen as still`);
    }
    // Matt, 2026-12-24: "Keep it open" — a dim blinking dot.
    const open = glyphMotionFor('OPEN');
    assert.equal(open.motion, 'turning', 'the open seat blinks');
    assert.ok(open.alpha < glyphMotionFor('VIBE').alpha, 'the open seat stays dim');
    const b0 = sampleGlyphStrip('seat-open', { phase: 0, stateCode: 'OPEN' });
    const b1 = sampleGlyphStrip('seat-open', { phase: 2.2, stateCode: 'OPEN' });
    assert.notDeepEqual(b0, b1, 'the dot brightness changes with phase (the blink)');
    // the phase comes from the one musical clock, never accumulated from a wall-clock timer
    const strip = rd('./RoomGlyphStrip.jsx').replace(/\/\/.*$/gm, '');
    assert.match(strip, /getMusicalTime\(\)/, 'the strip reads the groove clock');
    assert.ok(!/Date\.now|performance\.now|phaseRef\.current \+=/.test(strip), 'no wall-clock phase');
    assert.match(strip, /addEventListener\?\.\('change'/, 'follows the reduced-motion switch live');
  },
);

ok('each seat samples deterministically onto 56x13 with nonzero signal and motion responds to phase/seed', () => {
  for (const seat of ROOM_SEATS) {
    const a = sampleGlyphStrip(seat, { phase: 0.4, stateCode: 'FLOW', seed: 7 });
    const b = sampleGlyphStrip(seat, { phase: 0.4, stateCode: 'FLOW', seed: 7 });
    assert.equal(a.length, GLYPH_COLS * GLYPH_ROWS, `${seat}: buffer size`);
    assert.deepEqual(a, b, `${seat}: deterministic`);
    const lit = a.filter((v) => v > 0.05).length;
    assert.ok(lit > 0, `${seat}: draws nonzero dots`);
    for (const v of a) assert.ok(v >= 0 && v <= 1, `${seat}: brightness bounded 0..1`);
  }
  // overlap varies with phase and with scene seed
  const o0 = sampleGlyphStrip('overlap', { phase: 0, stateCode: 'FLOW', seed: 1 });
  const o1 = sampleGlyphStrip('overlap', { phase: 1.2, stateCode: 'FLOW', seed: 1 });
  const o2 = sampleGlyphStrip('overlap', { phase: 0, stateCode: 'FLOW', seed: 99 });
  assert.notDeepEqual(o0, o1, 'overlap glyph moves with phase');
  assert.notDeepEqual(o0, o2, 'overlap glyph varies with scene seed');
});

ok(
  'RoomCodec renders all four seats, compact one-line cards, full-width log, INTERLOCK stage notes, and zero buttons',
  () => {
    const codec = rd('./RoomCodec.jsx');
    const css = rd('../../styles/panels.css');
    assert.match(codec, /className="room-directors"/);
    assert.match(codec, /className="codec-window codec-lois"/);
    assert.match(codec, /className="codec-window codec-davis"/);
    assert.match(codec, /className="codec-window codec-interlock"/);
    assert.match(codec, /className="codec-window codec-seat-open is-vacant"/);
    assert.match(codec, /<span className="codec-name">cover<\/span>/);
    assert.match(codec, /<span className="codec-name">overlap<\/span>/);
    assert.match(codec, /<span className="codec-name">interlock<\/span>/);
    assert.match(codec, /<span className="codec-name">seat open<\/span>/);
    assert.match(codec, /stage-note/, 'INTERLOCK moves render as stage notes');
    assert.ok(!/<button|onClick|onKey|tabIndex/.test(codec), 'THE ROOM stays readout-only (no buttons)');
    assert.match(css, /\.room-directors \{\s*grid-column: 1 \/ -1;/);
    assert.match(css, /\.room-codec > \.codec-transcript \{\s*grid-column: 1 \/ -1;/);
    assert.match(css, /\.codec-seat-open\.is-vacant[\s\S]*border-style: dashed;/);
  },
);

console.log(`roomGlyphs.selfcheck: ${n} checks passed`);
