// glowWeight.selfcheck.mjs — the glow swells and settles, the beat no longer sends rings out from the centre, and a hit
// comes in quickly and lets go slowly (Matt, 2026-12-22).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGlowWeight, comeOn, COME_SEC, LEAVE_SEC } from './glowWeight.mjs';
import { accumRecipeParams, applyAudioEnvelope } from './accum.mjs';
import { createBallisticsState, processBallistics, LIVE_BALLISTICS, BALLISTICS_DEFAULTS } from './audioBallistics.mjs';

let n = 0;
const ok = (name, fn) => {
  fn();
  n++;
  console.log(`  [ok] ${name}`);
};
const FPS = 60;
const beatAt = (t) => Math.max(0, 1 - ((t * 2) % 1) * 2.2); // 120 BPM
const base = accumRecipeParams({ fade: 0.9, optics: 0.08, tunnel: 0.25, prism: 0.25, background: '#000000' });
/** The recipe over `secs`, with the sound as it comes (raw) or as the buffer hears it. */
const run = (secs, soundAt, slow) => {
  const live = createBallisticsState();
  const w = createGlowWeight();
  const out = [];
  for (let i = 0; i < secs * FPS; i++) {
    const s = processBallistics(live, soundAt(i / FPS), 1000 / FPS, slow ? LIVE_BALLISTICS : BALLISTICS_DEFAULTS);
    out.push(applyAudioEnvelope(base, slow ? w.hear(s, 1 / FPS) : s, {}));
  }
  return out;
};
const swing = (rows, k) => Math.max(...rows.map((r) => r[k])) - Math.min(...rows.map((r) => r[k]));
const step = (rows, k) => Math.max(...rows.slice(1).map((r, i) => Math.abs(r[k] - rows[i][k])));

ok('A the beat: glow and zoom no longer jump with each hit', () => {
  const at = (t) => ({ rms: 0.7, beatPulse: beatAt(t) });
  const before = run(8, at, false).slice(4 * FPS);
  const after = run(8, at, true).slice(4 * FPS);
  for (const k of ['optics', 'tunnelZoom', 'prismUv']) {
    if (before[0][k] === undefined) continue;
    assert.ok(step(after, k) < step(before, k) / 6, `${k}: ${step(after, k)} against ${step(before, k)}`);
    assert.ok(swing(after, k) < swing(before, k) / 2, `${k} swing: ${swing(after, k)} against ${swing(before, k)}`);
  }
  assert.ok(after[0].tunnelZoom > base.tunnelZoom, 'loud music still opens the tunnel');
});
ok('B a swell starts and lets go without a corner', () => {
  const rows = run(12, (t) => ({ rms: t < 5 ? 0.9 : 0, beatPulse: 0 }), true).map(
    (r) => r.opticsAmount ?? r.bloomAmount,
  );
  const d = rows.slice(1).map((v, i) => v - rows[i]);
  const top = Math.max(...d.map(Math.abs));
  for (let i = 1; i < d.length; i++) assert.ok(Math.abs(d[i] - d[i - 1]) < top / 4, `no corner at frame ${i}`);
});
ok('C silence comes back to exactly the dial', () => {
  const w = createGlowWeight();
  for (let i = 0; i < 60; i++) w.hear({ rms: 1, beatPulse: 1 }, 1 / 60);
  let s;
  for (let i = 0; i < 30 * 60; i++) s = w.hear({ rms: 0, beatPulse: 0 }, 1 / 60);
  assert.deepEqual(s, { rms: 0, flux: 0, beatPulse: 0 });
  assert.deepEqual(applyAudioEnvelope(base, s, {}), { ...base });
});
ok('D a held frame moves nothing; junk is silence', () => {
  const w = createGlowWeight();
  const a = w.hear({ rms: 1 }, 1 / 60);
  assert.deepEqual(w.hear({ rms: 1 }, 0), a);
  assert.ok(Number.isFinite(w.hear({ rms: NaN, beatPulse: Infinity }, NaN).rms));
  assert.ok(Number.isFinite(w.hear(null, 1 / 60).rms));
});
ok('E trails come on over about a second and leave in less; the first frame is taken as it is', () => {
  const w = createGlowWeight();
  assert.equal(w.come(true, 1 / 60), 1, 'a project that opens with trails opens with them');
  const off = createGlowWeight();
  assert.equal(off.come(false, 1 / 60), 0);
  const rows = [];
  for (let t = 0; t <= COME_SEC + 0.05; t += 1 / 60) rows.push(off.come(true, 1 / 60));
  assert.ok(rows[0] > 0 && rows[0] < 0.01 && rows.at(-1) === 1);
  assert.ok(rows.every((v, i) => !i || v >= rows[i - 1]));
  const mid = off.come(false, LEAVE_SEC / 2);
  assert.ok(mid > 0 && mid < 1);
  assert.ok(off.come(true, 1 / 60) > 0.4, 'a tap back turns round where it stands');
});
ok('F coming on grows the glow, leaving shortens the trails, and home is the params untouched', () => {
  const p = { fade: 0.9, optics: 0.2, tunnel: 0.5, prism: 0.4, flow: 1, ribbon: true, leave: true, leaveFade: 0.2 };
  assert.equal(comeOn(p, 1, false), p);
  const on = comeOn(p, 0.5, false);
  assert.deepEqual([on.optics, on.tunnel, on.prism, on.fade, on.ribbon], [0.1, 0.25, 0.2, 0.9, true]);
  const gone = accumRecipeParams({ ...comeOn(p, 1e-6, true), background: '#000000' });
  assert.equal(gone.echoes ?? 0, 0);
  assert.ok(gone.keep < 1e-5, 'at the end of the leave nothing of the last frame is kept');
});
ok('G a hit is quick in and slow to settle, at any frame rate', () => {
  const hit = (fps, live) => {
    const st = createBallisticsState();
    let peak = 0;
    let at = 0;
    let settled = 0;
    for (let i = 0; i < fps * 2; i++) {
      const v = processBallistics(st, { beatPulse: 0.9 ** ((i / fps) * 60) }, 1000 / fps, live).beatPulse;
      if (v > peak) [peak, at] = [v, i / fps];
      if (v > peak / 10) settled = i / fps;
    }
    return { at, settled };
  };
  for (const fps of [30, 60]) {
    const now = hit(fps, LIVE_BALLISTICS);
    assert.ok(now.at < 0.13, `${fps} fps: in by ${now.at}`);
    assert.ok(now.settled > 0.4 && now.settled < 0.8, `${fps} fps: settled by ${now.settled}`);
    assert.ok(hit(fps, BALLISTICS_DEFAULTS).settled < 0.25, 'the old follower had dropped it by then');
  }
  const steady = [30, 60, 120].map((fps) => {
    const st = createBallisticsState();
    let v;
    for (let i = 0; i < fps * 3; i++) v = processBallistics(st, { rms: 0.7 }, 1000 / fps, LIVE_BALLISTICS).rms;
    return v;
  });
  assert.ok(Math.max(...steady) - Math.min(...steady) < 1e-3, `the level does not move with the frame rate: ${steady}`);
});
ok('H the loop: a played take and a test still are drawn as they are; a shed takes trails off at once', () => {
  const loop = readFileSync(new URL('./liveLoop.mjs', import.meta.url), 'utf8');
  assert.ok(loop.includes('glowRides: s.markLaw === undefined && !stillRun'));
  const hears = loop.indexOf('const heard = glowRides ? glowWeight.hear(sound, paused ? 0 : dtSec) : sound');
  assert.ok(hears > 0 && hears < loop.indexOf('} else if (drawTrails) {'), 'heard on every shown frame, trails or not');
  assert.ok(loop.includes('accumOn || (trails > 0 && accumActive && !accumShed && !frozen)'));
  assert.ok(loop.includes('accumAudio: (accumAudio || 0) * trails'), 'a routed sound leaves with the trails');
  assert.ok(loop.includes('const ballisticsParams = LIVE_BALLISTICS;'));
});
console.log(`glowWeight.selfcheck: ${n} checks passed`);
