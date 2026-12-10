// hook.ts — the context hook.
//
// installHook patches the context's own methods (instance-level, so the
// prototype and any other context stay untouched) and counts what the
// overlay needs while feeding the resource tracker. Design rules:
//
//   - LOW OVERHEAD: a wrapper is one boolean check + integer increments
//     + the original call. Nothing allocates on the hot path.
//   - DISABLED MEANS INVISIBLE: with `enabled` false every wrapper
//     calls straight through; production hosts can also simply never
//     install (see the no-op inspector in index.ts).
//   - RESTORABLE: dispose() puts every original method back.
//
// Triangle counting follows the draw mode honestly: TRIANGLES counts
// vertices/3, strips and fans count n-2, lines and points count 0 —
// points/lines are not triangles and are not dressed up as any.

import { ResourceTracker } from './resources.js';
import type { GL } from './types.js';

export interface FrameCounters {
  drawCalls: number;
  triangles: number;
  textureBinds: number;
}

export interface HookHandle {
  counters: FrameCounters;
  resetCounters(): void;
  dispose(): void;
}

/** Exported for the frame capture, which counts triangles with the
 *  same honest mode math instead of growing a second copy. */
export function trianglesFor(gl: GL, mode: number, count: number): number {
  switch (mode) {
    case gl.TRIANGLES:
      return Math.floor(count / 3);
    case gl.TRIANGLE_STRIP:
    case gl.TRIANGLE_FAN:
      return Math.max(0, count - 2);
    default:
      return 0;
  }
}

export function installHook(gl: GL, tracker: ResourceTracker, enabled: () => boolean): HookHandle {
  const counters: FrameCounters = { drawCalls: 0, triangles: 0, textureBinds: 0 };
  const originals = new Map<string, Function>();
  const boundTextures = new Map<number, WebGLTexture | null>();
  const boundBuffers = new Map<number, WebGLBuffer | null>();
  const shaderBytes = new Map<WebGLShader, number>();
  let activeTextureTarget = gl.TEXTURE_2D;

  function patch(name: string, wrap: (orig: Function) => Function): void {
    const orig = (gl as any)[name];
    if (typeof orig !== 'function') return;
    originals.set(name, orig);
    (gl as any)[name] = wrap(orig.bind(gl));
  }

  // ---- draw counting -------------------------------------------------
  const draw = (countFrom: (args: any[]) => number) =>
    function (orig: Function) {
      return function (this: unknown, ...args: any[]) {
        if (enabled()) {
          counters.drawCalls++;
          counters.triangles += trianglesFor(gl, args[0], countFrom(args));
        }
        return orig(...args);
      };
    };
  patch('drawArrays', draw((a) => a[2]));
  patch('drawElements', draw((a) => a[1]));
  patch('drawArraysInstanced', draw((a) => a[2] * a[3]));
  patch('drawElementsInstanced', draw((a) => a[1] * a[4]));
  if ((gl as any).drawArraysInstancedANGLE) patch('drawArraysInstancedANGLE', draw((a) => a[2] * a[3]));
  if ((gl as any).drawElementsInstancedANGLE) patch('drawElementsInstancedANGLE', draw((a) => a[1] * a[4]));

  // ---- textures ------------------------------------------------------
  patch('createTexture', (orig) => (...args: any[]) => {
    const tex = orig(...args);
    if (enabled() && tex) tracker.onCreateTexture(tex);
    return tex;
  });
  patch('deleteTexture', (orig) => (...args: any[]) => {
    if (enabled() && args[0]) tracker.onDeleteTexture(args[0]);
    return orig(...args);
  });
  patch('activeTexture', (orig) => (...args: any[]) => {
    // The texture-unit enum offset is TEXTURE0; the bind target is
    // tracked per unit below via bindTexture's target argument.
    void args;
    return orig(...args);
  });
  patch('bindTexture', (orig) => (...args: any[]) => {
    if (enabled()) {
      counters.textureBinds++;
      boundTextures.set(args[0], args[1]);
      tracker.boundTexture = args[1];
      activeTextureTarget = args[0];
    }
    return orig(...args);
  });
  patch('texImage2D', (orig) => (...args: any[]) => {
    if (enabled()) {
      const tex = boundTextures.get(activeTextureTarget) ?? tracker.boundTexture;
      if (args.length >= 9) {
        // (target, level, internalformat, width, height, border, format, type, src)
        tracker.onTexImage(gl, tex, args[3], args[4], args[2]);
      } else if (args.length >= 6) {
        // (target, level, internalformat, format, type, source)
        const src: any = args[5];
        tracker.onTexImage(gl, tex, src?.width ?? 0, src?.height ?? 0, args[2]);
      }
    }
    return orig(...args);
  });
  patch('generateMipmap', (orig) => (...args: any[]) => {
    if (enabled()) tracker.onGenerateMipmap(boundTextures.get(args[0]) ?? tracker.boundTexture);
    return orig(...args);
  });

  // ---- buffers -------------------------------------------------------
  patch('createBuffer', (orig) => (...args: any[]) => {
    const buf = orig(...args);
    if (enabled() && buf) tracker.onCreateBuffer(buf);
    return buf;
  });
  patch('deleteBuffer', (orig) => (...args: any[]) => {
    if (enabled() && args[0]) tracker.onDeleteBuffer(args[0]);
    return orig(...args);
  });
  patch('bindBuffer', (orig) => (...args: any[]) => {
    if (enabled()) {
      boundBuffers.set(args[0], args[1]);
      tracker.boundBuffer = args[1];
    }
    return orig(...args);
  });
  patch('bufferData', (orig) => (...args: any[]) => {
    if (enabled()) {
      const data = args[1];
      const bytes = typeof data === 'number' ? data : (data?.byteLength ?? 0);
      tracker.onBufferData(boundBuffers.get(args[0]) ?? tracker.boundBuffer, bytes);
    }
    return orig(...args);
  });

  // ---- programs & shaders --------------------------------------------
  patch('createProgram', (orig) => (...args: any[]) => {
    const prog = orig(...args);
    if (enabled() && prog) tracker.onCreateProgram(prog);
    return prog;
  });
  patch('deleteProgram', (orig) => (...args: any[]) => {
    if (enabled() && args[0]) tracker.onDeleteProgram(args[0]);
    return orig(...args);
  });
  patch('shaderSource', (orig) => (...args: any[]) => {
    if (enabled() && args[0]) shaderBytes.set(args[0], (args[1] ?? '').length);
    return orig(...args);
  });
  patch('attachShader', (orig) => (...args: any[]) => {
    if (enabled()) tracker.onShaderSource(args[0], shaderBytes.get(args[1]) ?? 0);
    return orig(...args);
  });

  return {
    counters,
    resetCounters() {
      counters.drawCalls = 0;
      counters.triangles = 0;
      counters.textureBinds = 0;
    },
    dispose() {
      for (const [name, orig] of originals) (gl as any)[name] = orig;
      originals.clear();
    },
  };
}
