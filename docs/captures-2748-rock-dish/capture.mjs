// node docs/captures-2748-rock-dish/capture.mjs  (from app/) — the CULTURE dish round the pointer at OBSTACLE 0 / 50 / 100.
// The REAL world (engine/cultureWorld.mjs, motion law v1) with the rock set as the shell sets it. The dish has no render path on the
// stage, so these are drawings OF ITS DATA, not frames of the app: `swarm-*` draws each body's path over the last 100 world steps,
// `creatures-*` each head's path over 30 s, with the creatures at the end from the world's own debug drawing. The red cross
// is the pointer, the faint circle its RADIUS.
import { writeFileSync } from "node:fs";
import { Resvg } from "../../app/node_modules/@resvg/resvg-js/index.js";
import { cultureCitizensDebugSvg } from "../../app/src/engine/cultureCitizens.mjs";
import { CULTURE_TAKE_SHEET } from "../../app/src/engine/cultureLab.mjs";
import {
  castCultureTake,
  createCultureWorld,
  cultureCitizenAt,
  dealCultureHandCurrent,
  setCultureRock,
  stepCultureWorld,
} from "../../app/src/engine/cultureWorld.mjs";

const P = { x: 960, y: 540, radius: 230.4 };
const INK = ["#12a594", "#e5484d", "#f5a623", "#6e56cf", "#3e63dd", "#222222"];
const MARK = `<circle cx="${P.x}" cy="${P.y}" r="${P.radius}" fill="none" stroke="#999" stroke-width="2" stroke-dasharray="8 10"/><path d="M${P.x - 16} ${P.y}h32M${P.x} ${P.y - 16}v32" stroke="#d00" stroke-width="5"/>`;
const line = (pts, color, w, o) => {
  // a path breaks where a body wraps across the dish's edge
  let d = "";
  pts.forEach(([x, y], i) => {
    const q = pts[i - 1];
    d += `${!q || Math.hypot(x - q[0], y - q[1]) > 100 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
  });
  return `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" opacity="${o}"/>`;
};
const save = (name, body) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1920 1080"><rect width="1920" height="1080" fill="#f4f1ea"/>${body}${MARK}</svg>`;
  const png = new Resvg(svg, { fitTo: { mode: "width", value: 960 } })
    .render()
    .asPng();
  writeFileSync(new URL(`./${name}.png`, import.meta.url), png);
};

/** The suite's own stream (cultureRock.selfcheck C1), seed 8: 140 bodies carried past the pointer by one wide gust. */
function swarm(dial) {
  let s = 8 + 9;
  const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const w = createCultureWorld({ seed: 8, motionLaw: 1 });
  const b = w.bodies;
  for (let i = 0; i < 140; i++) {
    b.alive[i] = 1;
    b.x[i] = 150 + r() * 420;
    b.y[i] = 300 + r() * 480;
    b.vx[i] = 3;
    b.radius[i] = 8;
  }
  b.count = 140;
  dealCultureHandCurrent(w, {
    x: 360,
    y: 540,
    vx: 3.2,
    vy: 0,
    strength: 0.2,
    radius: 700,
    lifeSteps: 400,
  });
  setCultureRock(w, { ...P, dial });
  const paths = Array.from({ length: 140 }, () => []);
  for (let k = 0; k < 330; k++) {
    stepCultureWorld(w);
    if (k >= 230) for (let i = 0; i < 140; i++) paths[i].push([b.x[i], b.y[i]]);
  }
  const drawn = paths.map((p, i) => {
    const [x, y] = p.at(-1);
    return `${line(p, INK[i % 6], 5, 0.45)}<circle cx="${x}" cy="${y}" r="8" fill="${INK[i % 6]}"/>`;
  });
  save(`swarm-${dial * 100}`, drawn.join(""));
}

function creatures(dial) {
  const w = createCultureWorld({ seed: 5, motionLaw: 1 });
  castCultureTake(w, CULTURE_TAKE_SHEET);
  setCultureRock(w, { ...P, dial });
  const heads = w.citizens.list.map((c) => c.first);
  const paths = heads.map(() => []);
  for (let k = 0; k < 3600; k++) {
    stepCultureWorld(w);
    if (k % 6 === 0)
      heads.forEach(
        (h, i) =>
          w.bodies.alive[h] && paths[i].push([w.bodies.x[h], w.bodies.y[h]]),
      );
  }
  const now = cultureCitizensDebugSvg(
    w.citizens.list
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => c.alive)
      .map(({ i }) => cultureCitizenAt(w, i)),
  );
  const inner = now
    .replace(/^<svg[^>]*>\s*<rect[^>]*\/>/, "")
    .replace(/<\/svg>\s*$/, "");
  save(
    `creatures-${dial * 100}`,
    paths.map((p, i) => line(p, INK[i % 6], 4, 0.6)).join("") + inner,
  );
}

for (const dial of [0, 0.5, 1]) {
  swarm(dial);
  creatures(dial);
}
