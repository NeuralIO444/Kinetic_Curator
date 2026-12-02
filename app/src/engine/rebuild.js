// engine/rebuild.js — the kc-rebuild/1 record and its kit renderer (#2629, spec docs/design/rebuild-spec.md §2).
//
// Pure: no imports, no DOM, no store. A rebuild is one library mark drawn as a recipe of simple parametric
// pieces (the shared kit: dot, ring, oval, ovalRing, block, frame, bar, tri, petal, arc). sanitizeRebuild is the door for a
// raw record; renderRebuild turns pieces into an SVG fragment in the 100-unit box, element for element the same
// as the prototype rebuild() in studio/assetRebuild/decompose.mjs (docs/design/stage-reachability-audit-2026-11-30.md §3).
// B2 (#2631) adds petal and arc; B2b (#2647) adds an optional dash field on ring and arc. Nothing on the live path imports this module yet (B1–B4 wire it in).

export const REBUILD_KIND = 'kc-rebuild/1';
export const REBUILD_MAX_PIECES = 64;
export const REBUILD_PIECE_KINDS = Object.freeze([
  'dot',
  'ring',
  'oval',
  'ovalRing',
  'block',
  'frame',
  'bar',
  'tri',
  'petal',
  'arc',
]);

// Required numeric fields per kind. `tri` carries its six vertex numbers in `p`.
const REQUIRED = new Map([
  ['dot', ['x', 'y', 'r']],
  ['ring', ['x', 'y', 'r', 'w']],
  ['oval', ['x', 'y', 'rx', 'ry', 'rot']],
  ['ovalRing', ['x', 'y', 'rx', 'ry', 'rot', 'w']],
  ['block', ['x', 'y', 'w', 'h', 'rot']],
  ['frame', ['x', 'y', 'w', 'h', 'rot', 'sw']],
  ['bar', ['x1', 'y1', 'x2', 'y2', 'w']],
  ['tri', ['p']],
  // petal: a filled lens between tips (x1,y1) and (x2,y2), bounded by two circular arcs. s1 / s2 are the signed
  // sagittas: leg 1 bulges s1 to the +n side of the tip-to-tip chord, leg 2 bulges s2 to the -n side, where
  // n = (-(y2-y1), x2-x1) / chord. Both > 0 is a lens, s2 < 0 a crescent; |s| < 0.001 is a straight leg.
  ['petal', ['x1', 'y1', 'x2', 'y2', 's1', 's2']],
  // arc: a stroked circular arc about (x,y), radius r > 0, from angle a0 to a1 in degrees (SVG screen angles, so a
  // larger a1 sweeps clockwise on screen). |a1 - a0| is clamped to 360.
  //
  // ring and arc also take an optional `dash`: [on, off, ...] in box units, drawn as stroke-dasharray. A dashed ring
  // starts at 3 o'clock and runs clockwise (SVG's own circle phase). A dashed arc starts at a0 and runs toward a1,
  // and a full-turn arc (|a1 - a0| >= 359.99) draws as two half-arcs from a0, so it keeps its direction and its phase.
  ['arc', ['x', 'y', 'r', 'a0', 'a1', 'w']],
]);
export const REBUILD_DASH_MAX_ENTRIES = 8;
// Every numeric field is clamped to ±REBUILD_MAX_MAG, so no piece can push an Infinity (or an overflowing product)
// into the markup. The 100-unit box never needs more than a few hundred; 1e4 is far outside it and still tame.
export const REBUILD_MAX_MAG = 1e4;
export const REBUILD_DASH_MAX_VALUE = 100;
const CAPS = new Set(['butt', 'round', 'square']);
const HEX = /^#[0-9a-fA-F]{3,8}$/;

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const r2 = (n) => Math.round(n * 100) / 100;

const clampMag = (v) => (v > REBUILD_MAX_MAG ? REBUILD_MAX_MAG : v < -REBUILD_MAX_MAG ? -REBUILD_MAX_MAG : v);

// Copy an array-like once into a plain array (one read of `length`, one read per index) so a getter, a Proxy or a
// sparse array can never show the validator one thing and the renderer another. null when it is not an array or reading throws.
function plainCopy(a, maxLen) {
  try {
    if (!Array.isArray(a)) return null;
    const n = a.length;
    if (!(n <= maxLen)) return null;
    const out = [];
    for (let i = 0; i < n; i++) out.push(a[i]);
    return out;
  } catch {
    return null;
  }
}

// A dash pattern: 1–8 finite numbers, each 0–100, at least one above 0.01 (else nothing would draw). Anything else is
// dropped whole, never repaired, so a bad pattern leaves a solid stroke. Validates a plain copy, never the original.
function sanitizeDash(d) {
  const c = plainCopy(d, REBUILD_DASH_MAX_ENTRIES);
  if (!c || c.length < 1) return null;
  for (let i = 0; i < c.length; i++) if (!isNum(c[i]) || c[i] < 0 || c[i] > REBUILD_DASH_MAX_VALUE) return null;
  return c.some((v) => v > 0.01) ? c : null;
}

function sanitizeInk(ink) {
  return ink === 'ink' || ink === 'accent' || (typeof ink === 'string' && HEX.test(ink)) ? ink : 'ink';
}

// One piece: a known kind with every required field finite, or null. Optional fields are kept only when valid.
// Each field is read from the raw piece exactly once, so a getter cannot answer differently the second time.
function sanitizePiece(p) {
  if (!isObj(p)) return null;
  let k;
  try {
    k = p.k;
    if (!REQUIRED.has(k)) return null;
    return sanitizeKnown(p, k);
  } catch {
    return null;
  }
}

function sanitizeKnown(p, k) {
  const out = { k };
  if (k === 'tri') {
    const tri = plainCopy(p.p, 6);
    if (!tri || tri.length !== 6 || !tri.every(isNum)) return null;
    out.p = tri.map(clampMag);
  } else {
    for (const f of REQUIRED.get(k)) {
      const v = p[f];
      if (!isNum(v)) return null;
      out[f] = clampMag(v);
    }
  }
  const rr = p.rr;
  if ((k === 'block' || k === 'frame') && isNum(rr) && rr > 0) out.rr = clampMag(rr);
  if (k === 'arc') {
    if (!(out.r > 0)) return null; // a zero or negative radius is no arc
    if (Math.abs(out.a1 - out.a0) > 360) out.a1 = out.a0 + (out.a1 > out.a0 ? 360 : -360);
  }
  if (k === 'ring' || k === 'arc') {
    const dash = sanitizeDash(p.dash);
    if (dash) out.dash = dash;
  }
  if (k === 'bar' || k === 'arc') {
    const cap = p.cap;
    out.cap = CAPS.has(cap) ? cap : 'butt';
  }
  out.ink = sanitizeInk(p.ink);
  const o = p.o;
  if (isNum(o)) out.o = Math.min(1, Math.max(0, o));
  return out;
}

/**
 * The door for a raw kc-rebuild/1 record. Returns a clean record or null.
 * Garbage in (not an object, wrong kind, an `of` that isAssetId does not accept, no usable pieces) → null.
 * Unknown piece kinds and pieces with a non-finite required field are dropped; at most REBUILD_MAX_PIECES are kept,
 * in draw order. `iou` is kept only when it is a finite number in 0–1.
 */
export function sanitizeRebuild(raw, isAssetId) {
  if (!isObj(raw) || raw.kind !== REBUILD_KIND) return null;
  if (typeof raw.of !== 'string' || typeof isAssetId !== 'function' || !isAssetId(raw.of)) return null;
  if (!Array.isArray(raw.pieces)) return null;
  const pieces = [];
  for (const p of raw.pieces) {
    if (pieces.length >= REBUILD_MAX_PIECES) break;
    const s = sanitizePiece(p);
    if (s) pieces.push(s);
  }
  if (!pieces.length) return null;
  const out = { kind: REBUILD_KIND, of: raw.of, pieces };
  if (isNum(raw.iou) && raw.iou >= 0 && raw.iou <= 1) out.iou = raw.iou;
  return out;
}

const dashAttr = (p) => (p.dash ? ` stroke-dasharray="${p.dash.join(' ')}"` : '');
const paint = (ink) => (ink === 'ink' ? 'var(--ink)' : ink === 'accent' ? 'var(--accent)' : ink);

function renderPiece(p) {
  const o = p.o !== undefined ? ` opacity="${p.o}"` : '';
  const c = paint(p.ink);
  switch (p.k) {
    case 'dot':
      return `<circle cx="${p.x}" cy="${p.y}" r="${p.r}" fill="${c}"${o}/>`;
    case 'ring':
      return `<circle cx="${p.x}" cy="${p.y}" r="${p.r}" fill="none" stroke="${c}" stroke-width="${p.w}"${dashAttr(p)}${o}/>`;
    case 'oval':
      return `<ellipse cx="${p.x}" cy="${p.y}" rx="${p.rx}" ry="${p.ry}" transform="rotate(${p.rot} ${p.x} ${p.y})" fill="${c}"${o}/>`;
    case 'ovalRing':
      return `<ellipse cx="${p.x}" cy="${p.y}" rx="${p.rx}" ry="${p.ry}" transform="rotate(${p.rot} ${p.x} ${p.y})" fill="none" stroke="${c}" stroke-width="${p.w}"${o}/>`;
    case 'block':
      return `<rect x="${r2(p.x - p.w / 2)}" y="${r2(p.y - p.h / 2)}" width="${p.w}" height="${p.h}"${p.rr ? ` rx="${p.rr}"` : ''} transform="rotate(${p.rot} ${p.x} ${p.y})" fill="${c}"${o}/>`;
    case 'frame':
      return `<rect x="${r2(p.x - p.w / 2)}" y="${r2(p.y - p.h / 2)}" width="${p.w}" height="${p.h}"${p.rr ? ` rx="${p.rr}"` : ''} transform="rotate(${p.rot} ${p.x} ${p.y})" fill="none" stroke="${c}" stroke-width="${p.sw}"${o}/>`;
    case 'bar':
      return `<line x1="${p.x1}" y1="${p.y1}" x2="${p.x2}" y2="${p.y2}" stroke="${c}" stroke-width="${p.w}" stroke-linecap="${p.cap}"${o}/>`;
    case 'tri':
      return `<path d="M${p.p[0]} ${p.p[1]}L${p.p[2]} ${p.p[3]}L${p.p[4]} ${p.p[5]}Z" fill="${c}" stroke="${c}" stroke-width="0.35" stroke-linejoin="round"${o}/>`;
    case 'petal':
      return renderPetal(p, c, o);
    case 'arc':
      return renderArc(p, c, o);
    default:
      return '';
  }
}

// One lens leg from the current point to (qx,qy): SVG arc with sagitta h (positive bulges to the left of travel in
// the petal's own frame, see REQUIRED). Straight when |h| is tiny.
function petalLeg(c, h, qx, qy) {
  if (Math.abs(h) < 0.001) return `L${qx} ${qy}`;
  const R = r2((c * c) / 4 / Math.abs(h) / 2 + Math.abs(h) / 2);
  return `A${R} ${R} 0 ${Math.abs(h) > c / 2 ? 1 : 0} ${h > 0 ? 0 : 1} ${qx} ${qy}`;
}

function renderPetal(p, c, o) {
  const chord = Math.hypot(p.x2 - p.x1, p.y2 - p.y1);
  if (!(chord > 1e-6)) return ''; // coincident tips enclose nothing
  const d = `M${p.x1} ${p.y1}${petalLeg(chord, p.s1, p.x2, p.y2)}${petalLeg(chord, p.s2, p.x1, p.y1)}Z`;
  return `<path d="${d}" fill="${c}"${o}/>`;
}

const FULL_TURN = 359.99; // degrees: a sweep this big or more is a full turn
const NEAR_FULL_CHORD = 0.05; // box units: past 180 degrees, endpoints this close (after rounding) cannot define an arc

// A dash pattern's repeat length: an odd-length list is drawn twice over, so it repeats at double its sum.
const dashPeriod = (dash) => dash.reduce((a, b) => a + b, 0) * (dash.length % 2 ? 2 : 1);

// A near-full or full-turn arc as two half-arcs from a0, each at most 180 degrees, so each one's endpoints are far
// apart and the circle cannot vanish. Direction follows the sign of the sweep. The second half starts its dash pattern
// where the first left off (stroke-dashoffset), so the phase runs on unbroken from a0. Opacity sits on a group so the
// two halves never double up where their caps meet.
function renderArcHalves(p, c, o) {
  const rad = Math.PI / 180;
  const sweep = p.a1 - p.a0;
  const at = (a) => [r2(p.x + p.r * Math.cos(a * rad)), r2(p.y + p.r * Math.sin(a * rad))];
  const [sx, sy] = at(p.a0);
  const [mx, my] = at(p.a0 + sweep / 2);
  const [ex, ey] = at(p.a1);
  const f = sweep > 0 ? 1 : 0;
  const head = (extra) =>
    `fill="none" stroke="${c}" stroke-width="${p.w}" stroke-linecap="${p.cap}"${dashAttr(p)}${extra}/>`;
  const half = Math.round((((Math.abs(sweep) / 2) * rad * p.r) % (p.dash ? dashPeriod(p.dash) : 1)) * 1000) / 1000;
  const off = p.dash && half ? ` stroke-dashoffset="${half}"` : '';
  const a = `<path d="M${sx} ${sy}A${p.r} ${p.r} 0 0 ${f} ${mx} ${my}" ${head('')}`;
  const b = `<path d="M${mx} ${my}A${p.r} ${p.r} 0 0 ${f} ${ex} ${ey}" ${head(off)}`;
  return o ? `<g${o}>${a}${b}</g>` : a + b;
}

function renderArc(p, c, o) {
  const sweep = p.a1 - p.a0;
  const cap = ` stroke-linecap="${p.cap}"${dashAttr(p)}`;
  const head = `fill="none" stroke="${c}" stroke-width="${p.w}"${cap}${o}/>`;
  if (Math.abs(sweep) >= FULL_TURN) {
    // solid: a circle. dashed: two half-arcs, so the dashes start at a0 and run the way the sweep runs
    return p.dash ? renderArcHalves(p, c, o) : `<circle cx="${p.x}" cy="${p.y}" r="${p.r}" ${head}`;
  }
  const rad = Math.PI / 180;
  const sx = r2(p.x + p.r * Math.cos(p.a0 * rad));
  const sy = r2(p.y + p.r * Math.sin(p.a0 * rad));
  const ex = r2(p.x + p.r * Math.cos(p.a1 * rad));
  const ey = r2(p.y + p.r * Math.sin(p.a1 * rad));
  if (!(Math.abs(sweep) > 1e-4)) return '';
  // a near-full arc whose rounded endpoints (almost) coincide draws nothing as one SVG arc: split it in two
  if (Math.abs(sweep) > 180 && Math.hypot(ex - sx, ey - sy) < NEAR_FULL_CHORD) return renderArcHalves(p, c, o);
  return `<path d="M${sx} ${sy}A${p.r} ${p.r} 0 ${Math.abs(sweep) > 180 ? 1 : 0} ${sweep > 0 ? 1 : 0} ${ex} ${ey}" ${head}`;
}

/**
 * Pieces → an SVG fragment for the 100-unit box, in draw order. Every piece goes through the same sanitiser as
 * sanitizeRebuild, so a bad colour or number can never reach the markup; at most REBUILD_MAX_PIECES render.
 */
export function renderRebuild(pieces) {
  if (!Array.isArray(pieces)) return '';
  let svg = '';
  let n = 0;
  for (const raw of pieces) {
    if (n >= REBUILD_MAX_PIECES) break;
    const p = sanitizePiece(raw);
    if (!p) continue;
    svg += renderPiece(p);
    n++;
  }
  return svg;
}
