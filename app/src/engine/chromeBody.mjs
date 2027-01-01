/**
 * chromeBody.mjs — #2767 (Loot CH1, Refs #2413): shader-side `chrome` fill.
 *
 * Rulings (2026-11-29, `docs/design/loot-gaps-spec.md` §4):
 *  - The ramp runs through the Look's own palette stops (no fixed silver, no
 *    new per-Look ramp to author).
 *  - A hard horizon band (compressed dark–bright–dark with a sharp line) from
 *    mark-local y; band position is a per-Look constant `chromeHorizon`.
 *  - Chrome is a fill type assigned per-instance (`chrome: true`), composes
 *    with `glass` as assigned (`a_glass` is untouched; chrome rides material
 *    body code 4 in `a_plate`), rides the scene contract, and replays exactly.
 *  - Unflagged marks never enter the chrome branch (`quadFeatureMask` compiles
 *    it out in `QUAD_FS_LEAN`) and are byte-identical.
 *
 * Taste defaults (listed in Choices for Matt):
 *  - CHROME_HORIZON_DEFAULT = 0.52 (slightly below mark center)
 *  - CHROME_HORIZON_EDGE    = 0.018 (sharp horizon cut half-width)
 *  - CHROME_SPEC_WIDTH      = 0.024 (specular ridge glint width above horizon)
 *  - CHROME_DARK_SCALE      = 0.65  (deepest trough darkening of darkest stop)
 *  - CHROME_BRIGHT_LIFT     = 0.25  (specular lift of brightest stop toward white)
 */
import { registerCostTier } from '../gl/costTiers.mjs';

export const CHROME_MATERIAL = 'chrome';
export const CHROME_BODY_CODE = 4;
export const CHROME_STOPS_COUNT = 5;

export const CHROME_HORIZON_DEFAULT = 0.52;
export const CHROME_HORIZON_MIN = 0.1;
export const CHROME_HORIZON_MAX = 0.9;

export const CHROME_HORIZON_EDGE = 0.018;
export const CHROME_SPEC_WIDTH = 0.024;
export const CHROME_DARK_SCALE = 0.65;
export const CHROME_BRIGHT_LIFT = 0.25;

/** Fallback stops when a hand-crafted contract sets `chrome: true` without `contract.chrome`. */
export const CHROME_DEFAULT_STOPS = Object.freeze([
  Object.freeze([0.06, 0.08, 0.12]),
  Object.freeze([0.22, 0.28, 0.38]),
  Object.freeze([0.52, 0.58, 0.66]),
  Object.freeze([0.82, 0.86, 0.92]),
  Object.freeze([0.96, 0.98, 1.0]),
]);

function parseChromeHorizon(raw) {
  if (raw === null || raw === undefined || typeof raw === 'boolean') return null;
  if (typeof raw === 'string' && raw.trim() === '') return null;
  const h = Number(raw);
  return Number.isFinite(h) ? h : null;
}

/** Return true when `layoutParams.chromeHorizon` carries a valid finite number (rejecting null, '', false). */
export function hasChromeHorizon(layoutParams) {
  return parseChromeHorizon(layoutParams?.chromeHorizon) !== null;
}

/** Resolve the per-Look `chromeHorizon` constant, clamped to [0.1, 0.9]. */
export function chromeHorizonFrom(layoutParams) {
  const h = parseChromeHorizon(layoutParams?.chromeHorizon);
  if (h === null) return CHROME_HORIZON_DEFAULT;
  return Math.min(CHROME_HORIZON_MAX, Math.max(CHROME_HORIZON_MIN, h));
}

function parseHexRgb01(hex) {
  if (typeof hex !== 'string') return null;
  const s = hex.trim().replace(/^#/, '');
  if (s.length === 3) {
    const r = parseInt(s[0] + s[0], 16);
    const g = parseInt(s[1] + s[1], 16);
    const b = parseInt(s[2] + s[2], 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return [r / 255, g / 255, b / 255];
  }
  if (s.length === 6) {
    const r = parseInt(s.slice(0, 2), 16);
    const g = parseInt(s.slice(2, 4), 16);
    const b = parseInt(s.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return [r / 255, g / 255, b / 255];
  }
  return null;
}

const luma709 = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const clamp01 = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const mix1 = (a, b, t) => a + (b - a) * t;
const mix3 = (a, b, t) => [mix1(a[0], b[0], t), mix1(a[1], b[1], t), mix1(a[2], b[2], t)];
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/**
 * Derive 5 luminance-ordered RGB stops (each `[r, g, b]` in 0..1) from the
 * Look's own palette (object with `.swatches` or array of hex strings).
 * Deterministic; falls back to CHROME_DEFAULT_STOPS only if no valid swatches exist.
 */
export function chromeStopsFromPalette(palette) {
  const raw = Array.isArray(palette) ? palette : Array.isArray(palette?.swatches) ? palette.swatches : [];
  const parsed = [];
  for (const sw of raw) {
    const rgb =
      Array.isArray(sw) && sw.length >= 3
        ? [clamp01(Number(sw[0]) || 0), clamp01(Number(sw[1]) || 0), clamp01(Number(sw[2]) || 0)]
        : parseHexRgb01(sw);
    if (rgb) parsed.push({ rgb, l: luma709(rgb) });
  }
  if (parsed.length === 0) return CHROME_DEFAULT_STOPS.map((c) => [...c]);
  parsed.sort((a, b) => a.l - b.l);

  const sampleAt = (u) => {
    if (parsed.length === 1) return [...parsed[0].rgb];
    const pos = clamp01(u) * (parsed.length - 1);
    const i0 = Math.floor(pos);
    const i1 = Math.min(parsed.length - 1, i0 + 1);
    return mix3(parsed[i0].rgb, parsed[i1].rgb, pos - i0);
  };

  const s0Raw = sampleAt(0);
  const s1 = sampleAt(0.25);
  const s2 = sampleAt(0.5);
  const s3 = sampleAt(0.75);
  const s4Raw = sampleAt(1);

  // Deepen the darkest stop for the crisp horizon trough and lift the brightest
  // stop slightly toward specular gleam while preserving the palette's own hue.
  const s0 = s0Raw.map((v) => clamp01(v * CHROME_DARK_SCALE));
  const s4 = s4Raw.map((v) => clamp01(mix1(v, 1, CHROME_BRIGHT_LIFT)));
  return [s0, s1, s2, s3, s4];
}

/**
 * Pure JS reference of `chromeShade` in `CHROME_GLSL`.
 * Evaluates the chrome reflection ramp at mark-local `y` in `[0, 1]` with
 * hard horizon band at `horizon` across the 5 palette stops `stops`.
 */
export function chromeShade(localY, horizon = CHROME_HORIZON_DEFAULT, stops = CHROME_DEFAULT_STOPS) {
  const y = clamp01(localY);
  const h = Math.min(
    CHROME_HORIZON_MAX,
    Math.max(CHROME_HORIZON_MIN, Number.isFinite(horizon) ? horizon : CHROME_HORIZON_DEFAULT),
  );
  const [s0, s1, s2, s3, s4] = stops;

  // Above horizon (sky): dark/mid -> bright compressed toward the horizon line.
  const uSky = clamp01(y / Math.max(h, 0.05));
  const skyCurve = Math.pow(uSky, 1.55);
  const skyLo = mix3(s1, s2, smoothstep(0.0, 0.45, skyCurve));
  const skyMid = mix3(skyLo, s3, smoothstep(0.35, 0.82, skyCurve));
  const skyCol = mix3(skyMid, s4, smoothstep(0.72, 1.0, skyCurve));

  // Below horizon (ground): deep dark trough -> shadow -> metallic bounce -> dark base.
  const uGnd = clamp01((y - h) / Math.max(1 - h, 0.05));
  const gndTrough = mix3(s0, s1, smoothstep(0.04, 0.36, uGnd));
  const gndBounce = mix3(gndTrough, s3, smoothstep(0.32, 0.66, uGnd) * (1 - smoothstep(0.66, 0.96, uGnd) * 0.65));
  const gndCol = mix3(gndBounce, s1, smoothstep(0.78, 1.0, uGnd) * 0.55);

  // Sharp horizon cut from peak sky highlight straight into the dark ground trough.
  const cut = smoothstep(h - CHROME_HORIZON_EDGE, h + CHROME_HORIZON_EDGE, y);
  let col = mix3(skyCol, gndCol, cut);

  // Crisp specular glint right above the horizon edge.
  const ridgeDist = (y - (h - CHROME_HORIZON_EDGE * 1.1)) / CHROME_SPEC_WIDTH;
  const ridge = Math.exp(-(ridgeDist * ridgeDist)) * (1 - cut);
  col = mix3(col, s4, clamp01(ridge * 0.65));
  return col;
}

/**
 * GLSL fragment helper — verbatim math of `chromeShade` above.
 * Injected into `QUAD_FS` in `app/src/gl/shaders.mjs`.
 */
export const CHROME_GLSL = `// #2767 (Loot CH1): shader-side chrome fill — Look palette ramp + hard horizon band from mark-local y.
vec3 chromeShade(float localY, float horizon, vec3 stops[5]) {
  float y = clamp(localY, 0.0, 1.0);
  float h = clamp(horizon, ${CHROME_HORIZON_MIN.toFixed(2)}, ${CHROME_HORIZON_MAX.toFixed(2)});
  float uSky = clamp(y / max(h, 0.05), 0.0, 1.0);
  float skyCurve = pow(uSky, 1.55);
  vec3 skyLo = mix(stops[1], stops[2], smoothstep(0.0, 0.45, skyCurve));
  vec3 skyMid = mix(skyLo, stops[3], smoothstep(0.35, 0.82, skyCurve));
  vec3 skyCol = mix(skyMid, stops[4], smoothstep(0.72, 1.0, skyCurve));
  float uGnd = clamp((y - h) / max(1.0 - h, 0.05), 0.0, 1.0);
  vec3 gndTrough = mix(stops[0], stops[1], smoothstep(0.04, 0.36, uGnd));
  vec3 gndBounce = mix(gndTrough, stops[3], smoothstep(0.32, 0.66, uGnd) * (1.0 - smoothstep(0.66, 0.96, uGnd) * 0.65));
  vec3 gndCol = mix(gndBounce, stops[1], smoothstep(0.78, 1.0, uGnd) * 0.55);
  float cut = smoothstep(h - ${CHROME_HORIZON_EDGE.toFixed(4)}, h + ${CHROME_HORIZON_EDGE.toFixed(4)}, y);
  vec3 col = mix(skyCol, gndCol, cut);
  float ridgeDist = (y - (h - ${(CHROME_HORIZON_EDGE * 1.1).toFixed(4)})) / ${CHROME_SPEC_WIDTH.toFixed(4)};
  float ridge = exp(-(ridgeDist * ridgeDist)) * (1.0 - cut);
  return mix(col, stops[4], clamp(ridge * 0.65, 0.0, 1.0));
}`;

registerCostTier('material/chrome-fill', {
  tier: 0,
  memoryBytes: 0,
  timeMs: 0.02,
  notes:
    '#2767 (Loot CH1): per-instance chrome fill ramp in QUAD_FS (~20 ALU, zero extra textures, zero stride change, compiled out by quadFeatureMask when no instance is chrome)',
});
