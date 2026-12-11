// rig.mjs — the capture rig's pure parts (#2781): widths, file names, the honest
// failure vocabulary, frame checks, a deterministic PNG encoder and a byte/pixel
// comparison. No browser, no app — selfcheck/rig.selfcheck.mjs pins all of it.

import { deflateSync } from 'node:zlib';

/** The two widths every capture runs at, the sizes of the #2606 close-out captures. */
export const WIDTHS = Object.freeze([
  Object.freeze({ name: 'desktop', viewport: Object.freeze({ width: 1440, height: 900 }) }),
  Object.freeze({ name: 'phone', viewport: Object.freeze({ width: 390, height: 844 }) }),
]);

/** The app's wall-clock readouts: they report the capturing machine's frame cost, so no
 *  two runs agree on them and they say nothing about the scene. The rig blanks them
 *  (visibility only). Found by diffing two runs of the same capture (2026-12-11): the
 *  master bar's status pill ("TAPE FULL · 199%", measured frame cost) and its meters
 *  (effective fps — the number AND its level bar: masking only the number left the bar's
 *  fill, 31 pixels, differing between runs). */
export const WALL_CLOCK_READOUTS = Object.freeze(['.master-bar .status-pill', '.master-bar .meter']);

/** File name for a full-app capture: scene + width label + exact viewport, so neither
 *  the scene nor the width can be mistaken. */
export function captureName(scene, width) {
  const v = width.viewport;
  return `${slug(scene)}--${width.name}-${v.width}x${v.height}.png`;
}

/** File name for the stage alone at one width: the presented frame at its render size. */
export function stageName(scene, width, frame) {
  return `${slug(scene)}--${width.name}-stage-${frame.width}x${frame.height}.png`;
}

export function slug(s) {
  const t = String(s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!t) throw new RigFailure('BAD_SCENE_NAME', `scene name ${JSON.stringify(s)} has no usable characters`);
  return t;
}

/** A capture that could not be taken as specified. `code` is stable (the exit report
 *  names it); `message` says what was seen. The rig never writes a file for one. */
export class RigFailure extends Error {
  constructor(code, message) {
    super(`${code}: ${message}`);
    this.code = code;
  }
}

/** The failure codes, each the reason a frame was refused. */
export const FAILURES = Object.freeze({
  STILL_TIMEOUT: 'the fixed-step still did not finish',
  LOAD_MISMATCH: 'the scene did not load exactly as the recipe says',
  EXPECT_FAILED: "the scene's own capture condition did not hold (e.g. no cast dealt)",
  NO_PRESENTED_FRAME: 'the app presented no frame to read',
  FRAME_SIZE_MISMATCH: "the presented frame's size is not the stage canvas's",
  BLANK_FRAME: 'the presented frame is a single colour',
  NOT_ADVANCED: 'the presented frame is older than the still',
  FOCUS_MISSING: "the scene's focus element is not on the page",
  SCREENSHOT_FAILED: 'the page screenshot did not complete',
  NOT_BYTE_STABLE: 'two runs of the same capture produced different bytes',
  PAGE_ERROR: 'the page threw while capturing',
  BAD_SCENE_NAME: 'the scene name cannot make a file name',
});

/** True when every pixel of an RGB frame is the same colour (a cleared or empty stage). */
export function isBlank(frame) {
  const d = frame && frame.rgb;
  if (!d || d.length < 3) return true;
  const r = d[0];
  const g = d[1];
  const b = d[2];
  for (let i = 3; i < d.length; i += 3) if (d[i] !== r || d[i + 1] !== g || d[i + 2] !== b) return false;
  return true;
}

// ---- PNG (encode) ------------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

/** Encode 8-bit RGB (channels 3) or RGBA (4) pixels as a PNG. Deterministic: same
 *  pixels in, same bytes out (filter 0 on every row, fixed zlib level, no metadata). */
export function encodePng(width, height, data, channels = 3) {
  if (channels !== 3 && channels !== 4) throw new Error('encodePng: channels must be 3 or 4');
  if (data.length !== width * height * channels) throw new Error('encodePng: data length does not match the size');
  const stride = width * channels;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(data.buffer, data.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = channels === 4 ? 6 : 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- comparison --------------------------------------------------------------

/** Where two decoded images ({ w, h, ch, data }) differ: pixel count and bounding box.
 *  Different sizes → { sizeDiffers: true }. Identical → { pixels: 0 }. */
export function pixelDelta(a, b) {
  if (!a || !b || a.w !== b.w || a.h !== b.h || a.ch !== b.ch) return { sizeDiffers: true };
  let pixels = 0;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -1;
  let y1 = -1;
  let max = 0;
  for (let y = 0; y < a.h; y++) {
    for (let x = 0; x < a.w; x++) {
      const i = (y * a.w + x) * a.ch;
      let d = 0;
      for (let c = 0; c < a.ch; c++) d = Math.max(d, Math.abs(a.data[i + c] - b.data[i + c]));
      if (d) {
        pixels++;
        if (d > max) max = d;
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
      }
    }
  }
  return pixels ? { pixels, max, box: [x0, y0, x1, y1] } : { pixels: 0 };
}
