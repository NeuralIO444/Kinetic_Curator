// wideColor.mjs — #2799 Part A: the live stage in Display P3 on a screen that has it, while FILM is on.
//
// The pipeline works in linear sRGB numbers without a ceiling, so bloom cores and saturated light can lie outside the
// sRGB triangle. FILM's curve scales their chroma back until they fit. On a P3 screen the canvas is tagged display-p3
// and the curve scales back to the P3 triangle instead. A colour inside sRGB (every palette hex) is the same colour
// either way, only written in other numbers.
//
// The canvas on the glass is the only thing that changes. Stills, exports, the mirror and DIRECTOR's eyes read the frame
// back through the sRGB resolve, as before. While WebM records the canvas itself, the canvas goes back to sRGB, because
// a video file carries no promise about P3.
import { injectCommon } from './effects/chunks.mjs';

/** Linear sRGB to linear Display P3, both D65. Rows. */
export const LIN_TO_P3 = [
  [0.8224621, 0.177538, 0],
  [0.0331941, 0.9668058, 0],
  [0.0170827, 0.0723974, 0.9105199],
];
export const lin2p3 = (c) => LIN_TO_P3.map((row) => row[0] * c[0] + row[1] * c[1] + row[2] * c[2]);

const num = (v) => v.toFixed(7);
/** Same matrix, as GLSL (columns first). */
export const P3_GLSL = `
vec3 kc_lin2p3(vec3 c) {
  return mat3(${[0, 1, 2].map((j) => LIN_TO_P3.map((row) => num(row[j])).join(', ')).join(', ')}) * c;
}
`;

// What a resolve shader says for sRGB, and what it says for P3: the curve fits its colour to the P3 triangle, and the one
// encode writes P3 numbers (the transfer curve is the same).
const FIT = 'bool filmInGamut(vec3 c) {\n';
const ENCODE = 'kc_lin2srgb(filmMap(c))';
export function wideFold(src, name) {
  if (src.split(FIT).length !== 2 || !src.includes(ENCODE)) throw new Error(`[wideColor] ${name}: the curve moved`);
  return src
    .replace(FIT, `${P3_GLSL}${FIT}  c = kc_lin2p3(c);\n`)
    .replaceAll(ENCODE, 'kc_lin2srgb(kc_lin2p3(filmMap(c)))');
}

/** An sRGB picture written in P3 numbers: for a FILM-off frame that shares the glass with a FILM one for a moment. */
export const TO_P3_FS = injectCommon(`#version 300 es
precision highp float;
uniform sampler2D u_src;
out vec4 o;
${P3_GLSL}
void main() {
  vec4 t = texelFetch(u_src, ivec2(gl_FragCoord.xy), 0);
  vec3 c = t.a > 1e-6 ? clamp(t.rgb / t.a, 0.0, 1.0) : vec3(0.0);
  o = vec4(clamp(kc_lin2srgb(kc_lin2p3(kc_srgb2lin(c))), 0.0, 1.0) * t.a, t.a);
}`);

let query = null;
let asked = true;
let recordings = 0;

/** `?p3=0` in the address keeps the stage in sRGB, to compare. */
export function askedForWide(search) {
  return !['0', 'off'].includes(new URLSearchParams(search || '').get('p3'));
}

/** Does the stage's screen show P3 now? Asked at every present, so a window dragged to another screen follows it. */
export function wideScreen() {
  if (query === null) {
    query = globalThis.matchMedia?.('(color-gamut: p3)') ?? false;
    asked = askedForWide(globalThis.location?.search);
  }
  return !!query && query.matches && asked && recordings === 0;
}

/** WebM records the canvas itself: sRGB until the returned function is called. */
export function holdStandardColor() {
  recordings += 1;
  let held = true;
  return () => {
    if (held) recordings -= 1;
    held = false;
  };
}
