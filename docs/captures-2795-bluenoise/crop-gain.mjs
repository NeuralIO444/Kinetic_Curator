// crop-gain.mjs — #2795: gain-lifted duplicates of the review crops.
//
//   node docs/captures-2795-bluenoise/crop-gain.mjs
//
// The 1:1 crops sit at 4–20/255 — the dither's home range, but too dark
// to judge on a monitor. These copies multiply the cropped window by 6
// (clamped) BEFORE the nearest-neighbour upscale, so the pattern itself
// is visible. They are evidence about PATTERN ONLY: the pair files are
// the honest renders; nothing here feeds a verdict about brightness.
import { readFileSync } from "node:fs";
import zlib from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { writePngFile } = await import(
  path.join(HERE, "../../app/src/gl/png.mjs")
);

function decodePng(pathname) {
  const buf = readFileSync(pathname);
  let pos = 8;
  let w = 0;
  let h = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
    } else if (type === "IDAT") idat.push(data);
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const px = new Uint8Array(w * h * 4);
  let prev = new Uint8Array(w * 4);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (w * 4 + 1)];
    const row = raw.subarray(y * (w * 4 + 1) + 1, (y + 1) * (w * 4 + 1));
    const cur = new Uint8Array(w * 4);
    for (let x = 0; x < w * 4; x++) {
      const a = x >= 4 ? cur[x - 4] : 0;
      const b = prev[x];
      const c = x >= 4 ? prev[x - 4] : 0;
      let v = row[x];
      if (f === 1) v = (v + a) & 0xff;
      else if (f === 2) v = (v + b) & 0xff;
      else if (f === 3) v = (v + ((a + b) >> 1)) & 0xff;
      else if (f === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff;
      }
      cur[x] = v;
    }
    px.set(cur, y * w * 4);
    prev = cur;
  }
  return { w, h, px };
}

const GAIN = 6;
// [pair file, window x, y, size, zoom] — the same windows capture.mjs used.
const JOBS = [
  ["ramp-bayer", 104, 32, 64, 6],
  ["ramp-stbn", 104, 32, 64, 6],
  ["ink-nebula-bayer", 448, 80, 96, 5],
  ["ink-nebula-stbn", 448, 80, 96, 5],
  ["film-bayer", 192, 176, 96, 5],
  ["film-stbn", 192, 176, 96, 5],
  ["accum-leave-bayer", 224, 16, 96, 5],
  ["accum-leave-stbn", 224, 16, 96, 5],
];
for (const [name, wx, wy, size, zoom] of JOBS) {
  const { w, px } = decodePng(path.join(HERE, `${name}.png`));
  const ow = size * zoom;
  const out = new Uint8Array(ow * ow * 4);
  for (let yy = 0; yy < ow; yy++)
    for (let xx = 0; xx < ow; xx++) {
      const s =
        ((wy + Math.floor(yy / zoom)) * w + (wx + Math.floor(xx / zoom))) * 4;
      const d = (yy * ow + xx) * 4;
      for (let c = 0; c < 3; c++) out[d + c] = Math.min(255, px[s + c] * GAIN);
      out[d + 3] = 255;
    }
  writePngFile(path.join(HERE, `${name}-crop-x6.png`), out, ow, ow);
  console.log(`  ${name}-crop-x6.png`);
}
console.log("gain crops done");
