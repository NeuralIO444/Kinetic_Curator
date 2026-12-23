// data/canon/garden.js — GARDEN GD0 (#2836, spec docs/design/garden-spec.md §2, G8): each Canon style's behaviours, as data.
//
// Four per style, one per family (G2, and WEAVE's C-F): an oscillator, a follow, a layout morph and a weave. DAVIS deals among them per pool on
// phrase boundaries (GD1+); nothing on stage reads them yet. Every record passes the `kc-behave/1` door, so each is
// exactly what a project could store. Wild in shape, slow in time (G3): periods of at least one beat, amplitudes the
// style's lean. All values are modest defaults — Choices for Matt on the PR.
//
//   lean.amp     how far the style moves (0..1 of the family's modest ceiling below)
//   lean.period  its oscillator's period in beats (≥ 1)
//   lean.wave    its oscillator's wave (rounded edges, G13)
//   lean.channel the oscillator's lead channel (x, y, rot, scale, hue, alpha)
//   lean.path    its follow leader's path
//   lean.layout  its morph's layout (G10)
//
// The precise styles (swiss, techno, pixel) tick square and short; the slow ones (japanese, engraved, organic) breathe
// on long sines; grunge and marks wander; op and memphis swell and bounce; bauhaus snaps to the grid.
// Pure data. No clock, no random.
import { CANON_STYLE_IDS } from './styles.js';
import { BEHAVE_KIND, sanitizeBehave } from '../../engine/garden.js';

/** The modest ceiling each channel's lean scales (taste call — Choices for Matt). */
export const CANON_GARDEN_CAPS = Object.freeze({ x: 0.35, y: 0.35, rot: 18, scale: 0.12, hue: 24, alpha: 0.25 });

const LEAN = Object.freeze({
  swiss: { amp: 0.5, period: 2, wave: 'square', channel: 'y', path: 'orbit', layout: 'grid' },
  bauhaus: { amp: 0.6, period: 2, wave: 'square', channel: 'rot', path: 'orbit', layout: 'grid' },
  japanese: { amp: 0.4, period: 8, wave: 'sine', channel: 'y', path: 'wander', layout: 'circle' },
  grunge: { amp: 0.8, period: 3, wave: 'triangle', channel: 'x', path: 'wander', layout: 'scatter' },
  engraved: { amp: 0.35, period: 8, wave: 'sine', channel: 'rot', path: 'wander', layout: 'spiral' },
  techno: { amp: 0.55, period: 1, wave: 'saw', channel: 'scale', path: 'lissajous', layout: 'grid' },
  pixel: { amp: 0.5, period: 1, wave: 'square', channel: 'x', path: 'orbit', layout: 'grid' },
  organic: { amp: 0.6, period: 6, wave: 'sine', channel: 'scale', path: 'wander', layout: 'circle' },
  op: { amp: 0.7, period: 4, wave: 'sine', channel: 'scale', path: 'lissajous', layout: 'spiral' },
  memphis: { amp: 0.75, period: 2, wave: 'triangle', channel: 'y', path: 'lissajous', layout: 'scatter' },
  marks: { amp: 0.65, period: 4, wave: 'triangle', channel: 'x', path: 'wander', layout: 'scatter' },
});

const r4 = (n) => Math.round(n * 10000) / 10000;

function recordsFor(style) {
  const l = LEAN[style];
  const lead = l.channel;
  const second = lead === 'rot' ? 'y' : 'rot'; // a quieter second channel, so the oscillator is never one-note
  const osc = sanitizeBehave({
    kind: BEHAVE_KIND,
    name: `${style} oscillate`,
    canon: style,
    family: 'oscillate',
    targets: { [lead]: r4(CANON_GARDEN_CAPS[lead] * l.amp), [second]: r4(CANON_GARDEN_CAPS[second] * l.amp * 0.35) },
    wave: l.wave,
    edgeBeats: l.wave === 'square' || l.wave === 'saw' ? 0.25 : 0.125,
    periodBeats: l.period,
    spread: { by: 'centre-distance', beats: r4(l.period / 2) },
  });
  const follow = sanitizeBehave({
    kind: BEHAVE_KIND,
    name: `${style} follow`,
    canon: style,
    family: 'follow',
    wave: 'sine',
    periodBeats: Math.max(4, l.period * 2),
    spread: { by: 'index', beats: 0.5 },
    follow: { leaderPath: l.path, lagBeats: r4(0.5 + (1 - l.amp)), homeSpring: r4(0.4 + 0.4 * (1 - l.amp)) },
  });
  const morph = sanitizeBehave({
    kind: BEHAVE_KIND,
    name: `${style} morph`,
    canon: style,
    family: 'morph',
    morph: { layout: l.layout, outBeats: 4, holdBeats: 4, backBeats: 4 }, // G12: 12 of a 16-beat phrase, home by its end
  });
  const weave = sanitizeBehave({
    kind: BEHAVE_KIND,
    name: `${style} weave`,
    canon: style,
    family: 'weave',
    // WEAVE (#2903): a loud style crosses quickly, a quiet one slowly
    weave: { spanBeats: 4, edgeBeats: r4(1 + 2 * (1 - l.amp)) },
  });
  return [osc, follow, morph, weave];
}

/** Every Canon style's four behaviours, keyed by style. Frozen. */
export const CANON_BEHAVES = Object.freeze(
  Object.fromEntries(CANON_STYLE_IDS.map((s) => [s, Object.freeze(recordsFor(s).map((r) => Object.freeze(r)))])),
);
/**
 * #2980 — the stack each style's oscillator may wear (engine/gardenStack.mjs). `swell`: how far a slow wave takes it down
 * between phrases (0..1), `peak`: its size at the top of the swell. `flat`: how much of the wave's top is cut, where the
 * mark rests (0..1), `slow`: how many times longer that wave is. The slow styles breathe, the bouncing ones rest at the
 * top; swiss, bauhaus and pixel tick on a square wave, which rests already. Choices for Matt.
 */
export const CANON_STACKS = Object.freeze({
  japanese: Object.freeze({ swell: 0.8, peak: 1.5 }),
  grunge: Object.freeze({ swell: 0.6, peak: 1.25 }),
  engraved: Object.freeze({ swell: 0.8, peak: 1.5 }),
  techno: Object.freeze({ swell: 0.6, peak: 1.25 }),
  organic: Object.freeze({ swell: 0.8, peak: 1.6 }),
  op: Object.freeze({ swell: 0.8, peak: 1.5 }),
  memphis: Object.freeze({ flat: 0.35, slow: 2 }),
  marks: Object.freeze({ flat: 0.3, slow: 2 }),
});
/** How far each style sways in the breeze (garden law 12), 0.8..1.2: its lean, and never its pace. Choices for Matt. */
export const CANON_BREEZE = Object.freeze(
  Object.fromEntries(CANON_STYLE_IDS.map((s) => [s, r4(0.8 + (0.4 * (LEAN[s].amp - 0.35)) / 0.45)])),
);
/** One style's behaviours ([] for an unknown style). */
export const canonBehavesFor = (style) => CANON_BEHAVES[style] || [];
