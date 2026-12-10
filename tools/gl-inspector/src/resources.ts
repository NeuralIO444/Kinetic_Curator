// resources.ts — the resource tracker.
//
// Hooks the context's creation/deletion calls and keeps a live census
// of textures, buffers and programs with size estimates. This is what
// answers "where did the GPU memory go" without a full frame capture:
// totals for the overlay, per-resource rows for the panel.
//
// Memory numbers are ESTIMATES and are named that way in every surface:
// a texture's bytes are w*h*bytesPerPixel from its last texImage2D,
// with a 4/3 factor when generateMipmap was observed for it. Compressed
// formats and driver padding are not modeled in this slice.

import type { BufferInfo, GL, ProgramInfo, ResourceTotals, TextureInfo } from './types.js';

/** Bytes per pixel for the common internal formats; anything unknown
 *  falls back to 4 (RGBA8) — a stated approximation, not a guess dressed
 *  as a measurement. */
function bytesPerPixel(gl: GL, internalFormat: number): number {
  switch (internalFormat) {
    case gl.RGBA:
    case 0x8814 /* RGBA32F */:
    case 0x8815 /* RGBA32I */:
      return internalFormat === gl.RGBA ? 4 : 16;
    case gl.RGB:
      return 3;
    case gl.LUMINANCE:
    case gl.ALPHA:
      return 1;
    case gl.DEPTH_COMPONENT:
      return 4;
    default:
      return 4;
  }
}

export class ResourceTracker {
  private textures = new Map<WebGLTexture, TextureInfo>();
  private buffers = new Map<WebGLBuffer, BufferInfo>();
  private programs = new Map<WebGLProgram, ProgramInfo>();
  private mipmapped = new Set<WebGLTexture>();
  private nextId = 1;

  // The currently-bound objects, mirrored from the hook's bind calls so
  // texImage2D/bufferData land on the right record.
  boundTexture: WebGLTexture | null = null;
  boundBuffer: WebGLBuffer | null = null;

  onCreateTexture(tex: WebGLTexture): void {
    this.textures.set(tex, { id: this.nextId++, width: 0, height: 0, bytesEstimate: 0 });
  }
  onDeleteTexture(tex: WebGLTexture): void {
    this.textures.delete(tex);
    this.mipmapped.delete(tex);
  }
  onTexImage(gl: GL, tex: WebGLTexture | null, width: number, height: number, internalFormat: number): void {
    if (!tex) return;
    const info = this.textures.get(tex);
    if (!info) return;
    info.width = width;
    info.height = height;
    const base = width * height * bytesPerPixel(gl, internalFormat);
    info.bytesEstimate = this.mipmapped.has(tex) ? Math.round(base * 1.34) : base;
  }
  onGenerateMipmap(tex: WebGLTexture | null): void {
    if (!tex) return;
    this.mipmapped.add(tex);
    const info = this.textures.get(tex);
    if (info && info.bytesEstimate > 0) info.bytesEstimate = Math.round((info.bytesEstimate / 1.0) * 1.34);
  }
  onCreateBuffer(buf: WebGLBuffer): void {
    this.buffers.set(buf, { id: this.nextId++, bytes: 0 });
  }
  onDeleteBuffer(buf: WebGLBuffer): void {
    this.buffers.delete(buf);
  }
  onBufferData(buf: WebGLBuffer | null, bytes: number): void {
    if (!buf) return;
    const info = this.buffers.get(buf);
    if (info) info.bytes = bytes;
  }
  onCreateProgram(prog: WebGLProgram): void {
    this.programs.set(prog, { id: this.nextId++, shaderBytes: 0 });
  }
  onDeleteProgram(prog: WebGLProgram): void {
    this.programs.delete(prog);
  }
  onShaderSource(prog: WebGLProgram | null, sourceBytes: number): void {
    if (!prog) return;
    const info = this.programs.get(prog);
    if (info) info.shaderBytes += sourceBytes;
  }

  /** The tracker's id for a live object, or null if untracked.
   *  Read-only lookups for the frame capture's state snapshots. */
  idOf(obj: unknown): number | null {
    if (obj == null) return null;
    return (
      this.textures.get(obj as WebGLTexture)?.id ??
      this.buffers.get(obj as WebGLBuffer)?.id ??
      this.programs.get(obj as WebGLProgram)?.id ??
      null
    );
  }
  textureInfo(tex: WebGLTexture | null): TextureInfo | undefined {
    return tex ? this.textures.get(tex) : undefined;
  }
  bufferInfo(buf: WebGLBuffer | null): BufferInfo | undefined {
    return buf ? this.buffers.get(buf) : undefined;
  }
  programInfo(prog: WebGLProgram | null): ProgramInfo | undefined {
    return prog ? this.programs.get(prog) : undefined;
  }

  totals(): ResourceTotals {
    let bytes = 0;
    for (const t of this.textures.values()) bytes += t.bytesEstimate;
    for (const b of this.buffers.values()) bytes += b.bytes;
    return {
      textures: this.textures.size,
      buffers: this.buffers.size,
      programs: this.programs.size,
      gpuMemoryEstimateBytes: bytes,
    };
  }

  /** Per-resource rows for a panel view (largest first). */
  largestTextures(limit = 10): TextureInfo[] {
    return [...this.textures.values()].sort((a, b) => b.bytesEstimate - a.bytesEstimate).slice(0, limit);
  }
}
