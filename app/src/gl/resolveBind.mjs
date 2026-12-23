/** #532 PR2 — live resolve defaults.
 *  ACES on, Bayer on, exposure 1.0. No panel this PR.
 *  #1830 — the exposure model (gl/exposureModel.mjs): opts.exposureStops
 *  (EV detents) is translated here into the linear u_exposure gain. An
 *  explicit linear opts.exposure still wins, so probes and goldens stay
 *  byte-identical; stops 0 yields gain exactly 1.
 */
import { snapExposureStops, stopsToGain } from './exposureModel.mjs';
// Bayer adds (b − 0.5) · amplitude to [0,1] colour (±half an 8-bit step);
// the STBN TPDF spans [−1, 1] at the same amplitude (±1 LSB, triangular).
export const DITHER_AMPLITUDE = 1 / 255;
export const RESOLVE_UNIFORMS = [
  'u_src',
  'u_aces',
  'u_exposure',
  'u_dither',
  'u_fxaa',
  'u_weave',
  'u_fake',
  'u_light',
  'u_shape',
  'u_film',
  'u_stbn',
  'u_stbnMode',
  'u_stbnFrame',
];

/** #1830 precedence: an explicit linear exposure (probes/goldens) wins; otherwise stops translate to gain; otherwise 1. */
export function resolveGain(opts = {}) {
  const { exposure = 1, exposureStops = null } = opts;
  if (!Number.isFinite(opts.exposure) && Number.isFinite(exposureStops))
    return stopsToGain(snapExposureStops(exposureStops));
  return Number.isFinite(exposure) ? exposure : 1;
}

/** `displayed`: the source is the frame as the viewer sees it (renderer.mjs filmDisplay): curve and exposure are in it. */
export function bindResolveProbe(gl, getLoc, opts = {}, displayed = false) {
  const {
    aces = 1,
    dither = 1,
    fxaa = 0, // #740 PR1 probe: off. PR2 flips it after Matt's eyes + re-bless.
    weave = null, // #741: [dx, dy] output px, or null = off (live present only; never stills)
    present = false, // true when drawing into the visible canvas (see u_present in resolveFs.mjs)
    fake = null, // [contact, wrap, shoulder], 0 = off
    light = null,
    film = 0, // #2794: 1 = linear buffer, filmic curve + encode. Absent = off.
    stbn = 0, // #2795: 1 = STBN TPDF dither replaces the 4x4 Bayer. Absent = Bayer.
    frame = 0, // #2795: the take/performance frame; the mask slice is frame mod 32.
  } = opts;
  gl.uniform1f(getLoc('u_aces'), aces && !displayed ? 1 : 0);
  gl.uniform1f(getLoc('u_exposure'), displayed ? 1 : resolveGain(opts));
  // Bayer adds (b - 0.5) * u_dither to [0,1] colour: ±half an 8-bit step.
  // 1.0 here was a visible full-range 4×4 mesh over the whole frame.
  gl.uniform1f(getLoc('u_fxaa'), fxaa ? 1 : 0);
  const wx = weave && Number.isFinite(weave[0]) ? weave[0] : 0;
  const wy = weave && Number.isFinite(weave[1]) ? weave[1] : 0;
  gl.uniform2f(getLoc('u_weave'), wx, wy);
  gl.uniform1f(getLoc('u_dither'), dither ? DITHER_AMPLITUDE : 0);
  const f = fake || [0, 0, 0];
  gl.uniform4f(getLoc('u_fake'), Number(f[0]) || 0, Number(f[1]) || 0, Number(f[2]) || 0, 0);
  const lx = light && Number.isFinite(light[0]) ? light[0] : 0.4;
  const ly = light && Number.isFinite(light[1]) ? light[1] : 0.7;
  gl.uniform2f(getLoc('u_light'), lx, ly);
  gl.uniform1f(getLoc('u_shape'), 0);
  gl.uniform1f(getLoc('u_film'), film && !displayed ? 1 : 0);
  gl.uniform1f(getLoc('u_stbnMode'), stbn ? 1 : 0);
  // #2795: a non-finite or negative frame never reaches the shader; the
  // slice is frame mod 32, computed in the shader.
  gl.uniform1f(getLoc('u_stbnFrame'), Number.isFinite(frame) && frame > 0 ? Math.floor(frame) : 0);
  gl.uniform1f(getLoc('u_present'), present ? 1 : 0);
}
