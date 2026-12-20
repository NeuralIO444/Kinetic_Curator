// rasterDeadline.selfcheck.mjs — #2891: an atlas bake can no longer hang forever.
//
// rasterizeSvg (gl/liveAtlas.mjs) wrapped `new Image()` in a promise that settled only on onload / onerror. A decode
// that fired neither left bakeLiveAtlas pending, startStaticBuild (liveLoop.mjs) never reached its `finally`, and
// `building` stuck true for the session: no rebake on stage, every still held for good (#2874's stillBakeWait sat 27
// min). Now the raster has a deadline and rejects by name, so the #266 catch backs off, retries and, after
// RENDER_FAULT_FAILS, raises the RENDER FAULT pill — and the `finally` clears `building`.
//
// The Image is stubbed (Node has none): one that never fires, one that errors, one that loads (with a stub canvas).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RASTER_DEADLINE_MS, rasterizeSvg } from './liveAtlas.mjs';

let n = 0;
const ok = async (name, fn) => {
  await fn();
  n++;
  console.log(`  [ok] ${name}`);
};

const made = [];
const stubImage = (mode) => {
  globalThis.Image = class {
    constructor() {
      this.onload = null;
      this.onerror = null;
      made.push(this);
    }
    set src(v) {
      this._src = v;
      if (mode === 'error') setTimeout(() => this.onerror && this.onerror(), 5);
      if (mode === 'load') setTimeout(() => this.onload && this.onload(), 5);
      // 'never': neither event ever fires — the #2891 decode
    }
  };
};
globalThis.document = {
  createElement: () => ({
    getContext: () => ({
      clearRect() {},
      drawImage() {},
      getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h }),
    }),
  }),
};

await ok('the deadline is 15 s by default', () => assert.equal(RASTER_DEADLINE_MS, 15000));

await ok('a decode that never fires rejects by name at the deadline (was: pending forever)', async () => {
  stubImage('never');
  const t0 = performance.now();
  await assert.rejects(rasterizeSvg('<svg/>', 4, 4, { deadlineMs: 80 }), /SVG rasterization timed out after 0\.08 s/);
  const dt = performance.now() - t0;
  assert.ok(dt >= 70 && dt < 2000, `rejected after ${dt.toFixed(0)} ms`);
  const img = made.at(-1);
  assert.equal(img.onload, null, 'handlers detached');
  assert.equal(img.onerror, null);
});

await ok('an error still rejects as before, and the deadline never fires after it', async () => {
  stubImage('error');
  await assert.rejects(rasterizeSvg('<svg/>', 4, 4, { deadlineMs: 60 }), /SVG rasterization failed/);
  await new Promise((r) => setTimeout(r, 100)); // past the deadline: no second settle, no unhandled rejection
});

await ok('a decode that loads resolves the pixels as before, and the timer is cleared', async () => {
  stubImage('load');
  const img = await rasterizeSvg('<svg/>', 3, 2, { deadlineMs: 60 });
  assert.equal(img.width, 3);
  assert.equal(img.data.length, 3 * 2 * 4);
  await new Promise((r) => setTimeout(r, 100));
});

await ok('a late onload after the deadline changes nothing', async () => {
  stubImage('never');
  const p = rasterizeSvg('<svg/>', 4, 4, { deadlineMs: 30 });
  const img = made.at(-1);
  const late = img.onload;
  await assert.rejects(p, /timed out/);
  assert.equal(img.onload, null, 'nothing left to call');
  assert.equal(typeof late, 'function'); // the old handler, if a browser held it, settles a settled promise: a no-op
  late();
});

await ok('both rasters in the bake take the default deadline; the loop clears `building` on any bake failure', () => {
  const atlas = readFileSync(new URL('./liveAtlas.mjs', import.meta.url), 'utf8');
  const calls = atlas.match(/await rasterizeSvg\([^)]*\)[^;]*;/g) || [];
  assert.equal(calls.length, 2, calls.join(' | '));
  for (const c of calls) assert.ok(!/deadlineMs/.test(c), `${c}: the default deadline`);
  const loop = readFileSync(new URL('./liveLoop.mjs', import.meta.url), 'utf8');
  const at = loop.indexOf('async function startStaticBuild(');
  const body = loop.slice(at, loop.indexOf('\n  }\n', at));
  assert.ok(/await bakeLiveAtlas\(/.test(body), 'the build awaits the bake');
  assert.ok(
    /\} catch \(e\) \{[\s\S]*bakeConsecFails\+\+[\s\S]*RENDER_FAULT_FAILS/.test(body),
    '#266: back off, then fault',
  );
  assert.ok(/\} finally \{\s*if \(token === buildToken\) building = false;/.test(body), 'the finally clears building');
});

delete globalThis.Image;
delete globalThis.document;
console.log(`rasterDeadline.selfcheck: ok (${n} checks)`);
