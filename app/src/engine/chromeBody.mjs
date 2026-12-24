// chromeBody.mjs — CHROME (#2767, spec docs/design/loot-gaps-spec.md §4): a mark's ink read as polished metal. Pure.
//
// A ramp through the Look's own colours, darkest to lightest, laid as a chrome plate throws back a landscape: a sky that
// brightens toward the horizon, a hard line, then the dark ground lifting again toward the mark's foot. It lives in the mark's
// own box, so it turns with the mark. Matt, 2026-11-29: the palette's own stops, never a fixed silver; a hard horizon.
//
// Three expressions of one table: chromeAt (checks), CHROME_GLSL (the stage) and chromeGradientDef (composed stills).
// It rides over whatever body the mark has (flat, plate, wash, stipple) by `amount`, so the dial eases in from the mark as it
// was, and it leaves coverage alone. The accent and the drawing's own whites and blacks stay flat, as under every body.
import { registerCostTier } from '../gl/costTiers.mjs';

/** Where the line lies in the mark's box, from the top. Choice for Matt. */
export const CHROME_HORIZON = 0.54;
/** Above and below the line: [how far through that part, which of the five stops]. The jump between the two is the line. */
export const CHROME_SKY = Object.freeze([
  [0, 1],
  [0.45, 2],
  [0.82, 4],
  [1, 3],
]);
export const CHROME_GROUND = Object.freeze([
  [0, 0],
  [0.3, 1],
  [0.8, 3],
  [1, 4],
]);
/** The ends lean past the palette's own, so that a pale or a dark palette still has contrast: toward black, toward white. */
export const CHROME_DEEP = 0.35;
export const CHROME_SHINE = 0.55;
export const CHROME_STOPS = 5;

const STEPS = 127;
const step = (v) => Math.round(Math.min(1, Math.max(0, v)) * STEPS);
/** The material slot's code with chrome on top: the body's own code (0..3), the amount and the horizon in one whole number. */
export const chromeCode = (body, amount, horizon) =>
  step(amount) > 0 ? body + 4 * (step(amount) + 128 * step(horizon)) : body;

const rgbOf = (hex) => {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(hex ?? ''));
  if (!m) return null;
  const h = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1];
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
};
const light = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** The ramp's five stops from a palette, darkest first, sRGB 0..1. */
export function chromeStops(palette) {
  const own = (Array.isArray(palette?.swatches) ? palette.swatches : []).map(rgbOf).filter(Boolean);
  const all = (own.length ? own : [[0.5, 0.5, 0.5]]).sort((a, b) => light(a) - light(b));
  const stops = Array.from({ length: CHROME_STOPS }, (_, i) => {
    const at = (i / (CHROME_STOPS - 1)) * (all.length - 1);
    const k = Math.min(all.length - 1, Math.floor(at));
    return mix(all[k], all[Math.min(all.length - 1, k + 1)], at - k);
  });
  stops[0] = mix(stops[0], [0, 0, 0], CHROME_DEEP);
  stops[CHROME_STOPS - 1] = mix(stops[CHROME_STOPS - 1], [1, 1, 1], CHROME_SHINE);
  return stops;
}

function along(table, t, stops) {
  for (let i = 1; i < table.length; i++) {
    const [a, from] = table[i - 1];
    const [b, to] = table[i];
    if (t <= b) return mix(stops[from], stops[to], Math.max(0, (t - a) / (b - a)));
  }
  return stops[table[table.length - 1][1]];
}
/** The metal at height y (0 the top of the mark's box, 1 the foot). */
export const chromeAt = (y, stops, horizon = CHROME_HORIZON) =>
  y < horizon
    ? along(CHROME_SKY, Math.max(0, y) / horizon, stops)
    : along(CHROME_GROUND, (Math.min(1, y) - horizon) / (1 - horizon), stops);

const f = (v) => v.toFixed(4);
const walk = (table, t) =>
  table
    .slice(1)
    .map(
      ([at, k], i) =>
        `c = mix(c, u_chrome[${k}], clamp((${t} - ${f(table[i][0])}) / ${f(at - table[i][0])}, 0.0, 1.0));`,
    )
    .join('\n  ');
/** chromeShade(y, horizon, px): px is one screen pixel in the mark's own height, the softness of the line. */
export const CHROME_GLSL = /* glsl */ `
vec3 chromeSky(float t) {
  vec3 c = u_chrome[${CHROME_SKY[0][1]}];
  ${walk(CHROME_SKY, 't')}
  return c;
}
vec3 chromeGround(float t) {
  vec3 c = u_chrome[${CHROME_GROUND[0][1]}];
  ${walk(CHROME_GROUND, 't')}
  return c;
}
vec3 chromeShade(float y, float horizon, float px) {
  float below = clamp((y - horizon) / max(px, 1e-4) + 0.5, 0.0, 1.0);
  return mix(chromeSky(clamp(y / horizon, 0.0, 1.0)), chromeGround(clamp((y - horizon) / (1.0 - horizon), 0.0, 1.0)), below);
}`;

const hexOf = (rgb) =>
  `#${rgb
    .map((v) =>
      Math.round(v * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
/** The same metal as an SVG gradient, for a composed still: `ink` is the mark's flat ink, which it leaves by `amount`. */
export function chromeGradientDef(id, ink, stops, { amount = 1, horizon = CHROME_HORIZON } = {}) {
  const flat = rgbOf(ink) ?? [0, 0, 0];
  const part = (table, from, span) =>
    table.map(([t, k]) => `<stop offset="${f(from + span * t)}" stop-color="${hexOf(mix(flat, stops[k], amount))}"/>`);
  const all = [...part(CHROME_SKY, 0, horizon), ...part(CHROME_GROUND, horizon, 1 - horizon)];
  return `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${all.join('')}</linearGradient>`;
}

registerCostTier('light/chrome', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0.05,
  notes:
    '#2767: a seven-step ramp on the ink of chrome marks, inside the mark pass; no pass, texture or per-frame CPU of its own.',
});
