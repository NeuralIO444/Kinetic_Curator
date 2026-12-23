/**
 * bloom.page.mjs — the in-page half of the bloom selfcheck (#2736). Runs in headless Chromium via
 * bloom.html, driven by src/fx/bloom.selfcheck.mjs. It builds the REAL bridge with the REAL registered
 * effects (the same registerFxShaders the app calls), fills a layer target with a source image, runs the
 * chain, and reads the result back as float. No private shader copy: what is tested is what ships.
 */
import { createBridge } from '../bridge/bridge.mjs';
import { registerBuiltinEffects } from '../bridge/builtinEffects.mjs';
import { registerFxShaders } from '../effects/fxShaders.mjs';

export const SIZE = 128;

export function start() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('no webgl2');
  if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('EXT_color_buffer_float missing');
  gl.getExtension('OES_texture_float_linear');
  const bridge = createBridge(gl, canvas, { width: SIZE, height: SIZE, dpr: 1 });
  registerBuiltinEffects(bridge);
  registerFxShaders(bridge, gl);
  const L = bridge.layer('bloomtest');

  function upload(target, rgba) {
    gl.bindTexture(gl.TEXTURE_2D, target.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, SIZE, SIZE, 0, gl.RGBA, gl.FLOAT, new Float32Array(rgba));
    gl.bindTexture(gl.TEXTURE_2D, null);
  }
  function read(target) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb);
    const out = new Float32Array(SIZE * SIZE * 4);
    gl.readPixels(0, 0, SIZE, SIZE, gl.RGBA, gl.FLOAT, out);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return Array.from(out);
  }
  return {
    /** Run `steps` over `rgba` (premultiplied linear, SIZE*SIZE*4, row 0 at the bottom like GL). */
    run(rgba, steps) {
      upload(L.t0, rgba);
      const before = bridge.stats();
      const res = bridge.runChain('bloomtest', L.t0, steps);
      const after = bridge.stats();
      return {
        data: read(res),
        sameTarget: res === L.t0,
        framesRun: after.framesRun - before.framesRun,
        error: gl.getError(),
      };
    },
    /** Two pixels of an effect that changes nothing, fading at `wet`, reading a target of half its own size (the finish
     *  chain after ACCUM on a retina screen). */
    fadeOverHalfSize(wet) {
      const half = bridge.layer('halfsize', { div: 2 });
      gl.bindFramebuffer(gl.FRAMEBUFFER, half.t0.fb);
      gl.clearColor(0.8, 0.8, 0.8, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const step = { kind: 'grain', params: { amount: 0 }, wet };
      const px = read(bridge.runChain('bloomtest', half.t0, [step]));
      const at = (x, y) => px.slice((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4);
      return { low: at(10, 10), high: at(SIZE - 10, SIZE - 10), error: gl.getError() };
    },
    hasBloom: bridge.hasEffect('bloom'),
  };
}
