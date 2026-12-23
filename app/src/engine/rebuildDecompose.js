// engine/rebuildDecompose.js — B1 (#2630, spec docs/design/rebuild-spec.md §3): one library SVG fragment (100-unit box)
// → kc-rebuild/1 pieces (dot, ring, oval, ovalRing, block, frame, bar, tri). Ported from the prototype
// studio/assetRebuild/decompose.mjs (docs/design/stage-reachability-audit-2026-11-30.md §3): group transforms,
// curves flattened + simplified, dashed rings, filled paths ear-clipped.
// B2b (#2647): a dashed circle is one ring piece with a dash field, not one arc per dash.
// B2 (#2631): petal fits for curvy fills, arc fits for stroked curves, dashes on lines and paths.
// Pure and deterministic: no imports, no DOM, no node: modules, no randomness. Nothing on the live path imports it yet.
// The pieces are uncapped here (a complex mark can exceed REBUILD_MAX_PIECES); sanitizeRebuild in ./rebuild.js is the
// door that caps a record at 64. Pieces → SVG is renderRebuild in ./rebuild.js.

// ---------- affine ----------
const I = [1, 0, 0, 1, 0, 0];
const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const mscale = (m) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
function parseTransform(t) {
  let m = I;
  if (!t) return m;
  for (const [, fn, args] of t.matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const a = args
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    let n = I;
    if (fn === 'translate') n = [1, 0, 0, 1, a[0] || 0, a[1] || 0];
    else if (fn === 'scale') n = [a[0], 0, 0, a[1] ?? a[0], 0, 0];
    else if (fn === 'rotate') {
      const r = (a[0] * Math.PI) / 180,
        c = Math.cos(r),
        s = Math.sin(r);
      n = [c, s, -s, c, 0, 0];
      if (a.length === 3) n = mul(mul([1, 0, 0, 1, a[1], a[2]], n), [1, 0, 0, 1, -a[1], -a[2]]);
    } else if (fn === 'matrix') n = a;
    else if (fn === 'skewX') n = [1, 0, Math.tan((a[0] * Math.PI) / 180), 1, 0, 0];
    else if (fn === 'skewY') n = [1, Math.tan((a[0] * Math.PI) / 180), 0, 1, 0, 0];
    m = mul(m, n);
  }
  return m;
}

// ---------- svg tokenizer ----------
const attrsOf = (s) => Object.fromEntries([...s.matchAll(/([\w:-]+)\s*=\s*"([^"]*)"/g)].map((m) => [m[1], m[2]]));
const INHERIT = [
  'stroke-dasharray',
  'fill',
  'stroke',
  'stroke-width',
  'opacity',
  'stroke-linecap',
  'fill-opacity',
  'stroke-opacity',
];
function* elements(svg) {
  const stack = [{ m: I, a: { fill: '#000' } }];
  for (const tk of svg.matchAll(/<(\/?)([a-zA-Z]+)([^>]*?)(\/?)>/g)) {
    const [, close, tag, rest, self] = tk;
    if (tag === 'defs' || tag === 'linearGradient' || tag === 'radialGradient' || tag === 'stop') continue;
    if (close) {
      if (tag === 'g' && stack.length > 1) stack.pop(); // a stray </g> never pops the root
      continue;
    }
    const a = attrsOf(rest);
    const top = stack[stack.length - 1];
    const own = { ...top.a };
    for (const k of INHERIT) if (a[k] !== undefined) own[k] = a[k];
    if (a.style)
      for (const d of a.style.split(';')) {
        const [k, v] = d.split(':').map((x) => x && x.trim());
        if (INHERIT.includes(k)) own[k] = v;
      }
    const m = mul(top.m, parseTransform(a.transform));
    if (tag === 'g') {
      if (!self) stack.push({ m, a: own });
      continue;
    }
    yield { tag, a, st: own, m };
  }
}
const paintOf = (v) =>
  !v || v === 'none' ? null : /accent/.test(v) ? 'accent' : /ink/.test(v) ? 'ink' : v.startsWith('url(') ? 'ink' : v;
const num = (v, d = 0) => (v === undefined ? d : parseFloat(v));

// ---------- path flattening ----------
// Elliptical-arc flattening step. The fits (dot / oval / petal / arc) want a fine outline, 5 degrees; the triangle
// fallback does not, and gets 15 degrees (what B1 used) so a curvy fill is not triangulated into more pieces.
const ARC_STEP_FIT = Math.PI / 36;
const ARC_STEP_TRI = Math.PI / 12;
function flattenPath(d, arcStep = ARC_STEP_FIT) {
  const toks = [...d.matchAll(/[A-Za-z]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi)].map((m) => m[0]);
  let i = 0,
    cmd = null,
    x = 0,
    y = 0,
    sx = 0,
    sy = 0,
    lcx = null,
    lcy = null,
    lqx = null,
    lqy = null;
  const subs = [];
  let cur = null;
  const nx = () => parseFloat(toks[i++]);
  const push = (px, py) => {
    if (!cur) {
      cur = { pts: [[x, y]], closed: false };
      subs.push(cur);
    }
    cur.pts.push([px, py]);
  };
  const N = 10;
  while (i < toks.length) {
    if (/[A-Za-z]/.test(toks[i])) cmd = toks[i++];
    if (!cmd) {
      i++; // numbers before the first command are not a path — skip them
      continue;
    }
    const rel = cmd === cmd.toLowerCase(),
      C = cmd.toUpperCase();
    const ox = rel ? x : 0,
      oy = rel ? y : 0;
    if (C === 'M') {
      x = nx() + ox;
      y = nx() + oy;
      sx = x;
      sy = y;
      cur = { pts: [[x, y]], closed: false };
      subs.push(cur);
      cmd = rel ? 'l' : 'L';
      lcx = lqx = null;
    } else if (C === 'L') {
      const px = nx() + ox,
        py = nx() + oy;
      push(px, py);
      x = px;
      y = py;
      lcx = lqx = null;
    } else if (C === 'H') {
      const px = nx() + ox;
      push(px, y);
      x = px;
      lcx = lqx = null;
    } else if (C === 'V') {
      const py = nx() + oy;
      push(x, py);
      y = py;
      lcx = lqx = null;
    } else if (C === 'Z') {
      if (cur) {
        cur.closed = true;
        push(sx, sy);
      }
      x = sx;
      y = sy;
      cur = null;
      lcx = lqx = null;
      cmd = null; // a number straight after a Z belongs to no command: skipped above, never read as another Z for ever
    } else if (C === 'C' || C === 'S') {
      let x1, y1;
      if (C === 'C') {
        x1 = nx() + ox;
        y1 = nx() + oy;
      } else {
        x1 = lcx !== null ? 2 * x - lcx : x;
        y1 = lcx !== null ? 2 * y - lcy : y;
      }
      const x2 = nx() + ox,
        y2 = nx() + oy,
        x3 = nx() + ox,
        y3 = nx() + oy;
      for (let k = 1; k <= N; k++) {
        const t = k / N,
          u = 1 - t;
        push(
          u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3,
          u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3,
        );
      }
      lcx = x2;
      lcy = y2;
      lqx = null;
      x = x3;
      y = y3;
    } else if (C === 'Q' || C === 'T') {
      let x1, y1;
      if (C === 'Q') {
        x1 = nx() + ox;
        y1 = nx() + oy;
      } else {
        x1 = lqx !== null ? 2 * x - lqx : x;
        y1 = lqx !== null ? 2 * y - lqy : y;
      }
      const x2 = nx() + ox,
        y2 = nx() + oy;
      for (let k = 1; k <= N; k++) {
        const t = k / N,
          u = 1 - t;
        push(u * u * x + 2 * u * t * x1 + t * t * x2, u * u * y + 2 * u * t * y1 + t * t * y2);
      }
      lqx = x1;
      lqy = y1;
      lcx = null;
      x = x2;
      y = y2;
    } else if (C === 'A') {
      const rx0 = nx(),
        ry0 = nx(),
        rot = nx(),
        large = nx(),
        sweep = nx(),
        x2 = nx() + ox,
        y2 = nx() + oy;
      for (const [px, py] of arcPoints(x, y, rx0, ry0, rot, large, sweep, x2, y2, arcStep)) push(px, py);
      x = x2;
      y = y2;
      lcx = lqx = null;
    } else {
      i++;
    }
  }
  return subs.filter((s) => s.pts.length >= 2);
}
function arcPoints(x1, y1, rx, ry, phi, fa, fs, x2, y2, step) {
  if (!rx || !ry) return [[x2, y2]];
  const p = (phi * Math.PI) / 180,
    cp = Math.cos(p),
    sp = Math.sin(p);
  const dx = (x1 - x2) / 2,
    dy = (y1 - y2) / 2,
    x1p = cp * dx + sp * dy,
    y1p = -sp * dx + cp * dy;
  rx = Math.abs(rx);
  ry = Math.abs(ry);
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) {
    rx *= Math.sqrt(lam);
    ry *= Math.sqrt(lam);
  }
  const sgn = fa === fs ? -1 : 1;
  const num_ = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p,
    den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const co = sgn * Math.sqrt(Math.max(0, num_ / den));
  const cxp = (co * rx * y1p) / ry,
    cyp = (-co * ry * x1p) / rx;
  const cx = cp * cxp - sp * cyp + (x1 + x2) / 2,
    cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
  const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!fs && dt > 0) dt -= 2 * Math.PI;
  if (fs && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(4, Math.ceil(Math.abs(dt) / step)),
    out = [];
  for (let k = 1; k <= n; k++) {
    const t = t1 + (dt * k) / n;
    out.push([cx + rx * Math.cos(t) * cp - ry * Math.sin(t) * sp, cy + rx * Math.cos(t) * sp + ry * Math.sin(t) * cp]);
  }
  return out;
}

// ---------- simplification: merge near-collinear consecutive points ----------
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const [fx, fy] = pts[0],
    [lx, ly] = pts[pts.length - 1];
  if (Math.hypot(fx - lx, fy - ly) < 1e-6 && pts.length > 3) {
    let far = 1,
      fd = -1;
    for (let i = 1; i < pts.length - 1; i++) {
      const d = Math.hypot(pts[i][0] - fx, pts[i][1] - fy);
      if (d > fd) {
        fd = d;
        far = i;
      }
    }
    const a = simplify(pts.slice(0, far + 1), tol),
      b = simplify(pts.slice(far), tol);
    return [...a.slice(0, -1), ...b];
  }
  // Douglas–Peucker
  const dp = (a, b) => {
    let md = 0,
      mi = -1;
    const [ax, ay] = pts[a],
      [bx, by] = pts[b],
      L = Math.hypot(bx - ax, by - ay) || 1e-9;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L;
      if (d > md) {
        md = d;
        mi = i;
      }
    }
    return md > tol ? [...dp(a, mi).slice(0, -1), ...dp(mi, b)] : [pts[a], pts[b]];
  };
  return dp(0, pts.length - 1);
}

// ---------- triangulation (ear clipping) ----------
function triangulate(poly) {
  const P = poly.slice();
  if (P.length > 3 && Math.hypot(P[0][0] - P.at(-1)[0], P[0][1] - P.at(-1)[1]) < 1e-6) P.pop();
  if (P.length < 3) return [];
  let area = 0;
  for (let i = 0; i < P.length; i++) {
    const [a, b] = [P[i], P[(i + 1) % P.length]];
    area += a[0] * b[1] - b[0] * a[1];
  }
  const V = P.map((_, i) => i);
  if (area < 0) V.reverse();
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inside = (p, a, b, c) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  const tris = [];
  let guard = 0;
  while (V.length > 3 && guard++ < 5000) {
    let cut = false;
    for (let i = 0; i < V.length; i++) {
      const a = P[V[(i + V.length - 1) % V.length]],
        b = P[V[i]],
        c = P[V[(i + 1) % V.length]];
      if (cross(a, b, c) <= 0) continue;
      if (
        V.some(
          (j) => ![V[(i + V.length - 1) % V.length], V[i], V[(i + 1) % V.length]].includes(j) && inside(P[j], a, b, c),
        )
      )
        continue;
      tris.push([a, b, c]);
      V.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) break;
  }
  if (V.length === 3) tris.push(V.map((j) => P[j]));
  return tris;
}

// ---------- decomposition ----------
const r2 = (n) => Math.round(n * 100) / 100;
// the dash bounds sanitizeRebuild accepts (REBUILD_DASH_MAX_* in ./rebuild.js; this module stays import-free)
const DASH_MAX_ENTRIES = 8;
const DASH_MAX_VALUE = 100;
const DASH_MIN_ON = 0.01; // sanitizeRebuild keeps a dash only when at least one entry is above this
const r3 = (n) => Math.round(n * 1000) / 1000; // arc angles, in degrees

// ---------- B2 (#2631): fits. Everything below is bounded: a work budget per decomposeSvg call, a point cap per
// subpath and a dash cap per element, so hostile input degrades to the B1 behaviour (bars and triangles), never a hang.
const FIT = {
  fillTol: 0.35, // max boundary deviation (100-unit box) for a dot / oval / petal to stand in for a filled outline
  arcTol: 0.3, // max deviation of a stroked curve from its arc, and of an arc's belly between two samples
  lineTol: 0.25, // a run this close to its chord is a bar, not an arc
  maxPts: 1500, // subpaths with more points keep the B1 path (no fit)
  ops: 2e7, // distance-test budget per call
  maxDashes: 4096, // dash pieces per element; past it the stroke draws solid
  maxPieces: 1024, // pieces per decomposeSvg call; past it the rest of the mark is dropped
};
const D2R = Math.PI / 180;

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax,
    dy = by - ay,
    L2 = dx * dx + dy * dy;
  let t = L2 > 1e-12 ? ((px - ax) * dx + (py - ay) * dy) / L2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
// Largest distance from sample points of polyline A (densified to ~1 unit) to polyline B.
function devTo(A, B, budget) {
  let worst = 0;
  for (let i = 0; i + 1 < A.length; i++) {
    const n = Math.max(1, Math.ceil(Math.hypot(A[i + 1][0] - A[i][0], A[i + 1][1] - A[i][1])));
    for (let k = 0; k <= n; k++) {
      const x = A[i][0] + ((A[i + 1][0] - A[i][0]) * k) / n,
        y = A[i][1] + ((A[i + 1][1] - A[i][1]) * k) / n;
      let md = Infinity;
      for (let j = 0; j + 1 < B.length; j++) {
        const d = segDist(x, y, B[j][0], B[j][1], B[j + 1][0], B[j + 1][1]);
        if (d < md) md = d;
      }
      budget.ops -= B.length;
      if (md > worst) worst = md;
      if (budget.ops < 0) return Infinity;
    }
  }
  return worst;
}
const closeRing = (P) => (P.length && (P[0][0] !== P.at(-1)[0] || P[0][1] !== P.at(-1)[1]) ? [...P, P[0]] : P);
const hausdorff = (A, B, budget) => Math.max(devTo(A, B, budget), devTo(B, A, budget));

// Points of a petal leg from P to Q whose apex sits h along unit direction (ux,uy) from the chord midpoint.
function legPoints(P, Q, ux, uy, h, n) {
  if (Math.abs(h) < 0.001) return [P, Q];
  const c = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
  const R = (c * c) / (8 * Math.abs(h)) + Math.abs(h) / 2;
  const mx = (P[0] + Q[0]) / 2,
    my = (P[1] + Q[1]) / 2;
  const ax = mx + ux * h,
    ay = my + uy * h,
    sg = h > 0 ? 1 : -1;
  const cx = ax - sg * ux * R,
    cy = ay - sg * uy * R;
  const tA = Math.atan2(ay - cy, ax - cx);
  let dl = Math.atan2(P[1] - cy, P[0] - cx) - tA;
  dl = Math.atan2(Math.sin(dl), Math.cos(dl));
  const pts = [];
  for (let k = 0; k <= n; k++) {
    const t = tA + dl * (1 - (2 * k) / n);
    pts.push([cx + R * Math.cos(t), cy + R * Math.sin(t)]);
  }
  return pts;
}

// Polygon (closed, no repeated end) → one dot / oval / petal piece, or null when none holds within `tol` of the
// outline. A stroke laid over the same outline hides a fill deviation up to half its width, so callers widen `tol`.
function fitFill(poly, ink, base, budget, tol, oldCount) {
  const n = poly.length;
  if (n < 3 || n > FIT.maxPts || budget.ops <= 0) return null;
  let A = 0,
    cx = 0,
    cy = 0,
    sxx = 0,
    syy = 0,
    sxy = 0;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = poly[i],
      [x1, y1] = poly[(i + 1) % n],
      c = x0 * y1 - x1 * y0;
    A += c / 2;
    cx += (x0 + x1) * c;
    cy += (y0 + y1) * c;
    sxx += (x0 * x0 + x0 * x1 + x1 * x1) * c;
    syy += (y0 * y0 + y0 * y1 + y1 * y1) * c;
    sxy += (x0 * y1 + 2 * x0 * y0 + 2 * x1 * y1 + x1 * y0) * c;
  }
  if (!(Math.abs(A) > 1)) return null;
  cx /= 6 * A;
  cy /= 6 * A;
  const vx = sxx / (12 * A) - cx * cx,
    vy = syy / (12 * A) - cy * cy,
    cv = sxy / (24 * A) - cx * cy;
  const half = (vx + vy) / 2,
    dif = Math.sqrt(((vx - vy) / 2) ** 2 + cv * cv);
  const l1 = half + dif,
    l2 = half - dif;
  const ring = closeRing(poly);
  if (l1 > 0 && l2 > 0) {
    const rx = 2 * Math.sqrt(l1),
      ry = 2 * Math.sqrt(l2),
      th = 0.5 * Math.atan2(2 * cv, vx - vy);
    const round = Math.abs(rx - ry) < 0.05 * Math.max(rx, ry);
    const E = [];
    for (let k = 0; k <= 96; k++) {
      const t = (k / 96) * 2 * Math.PI,
        ex = rx * Math.cos(t),
        ey = ry * Math.sin(t);
      E.push([cx + ex * Math.cos(th) - ey * Math.sin(th), cy + ex * Math.sin(th) + ey * Math.cos(th)]);
    }
    if (hausdorff(ring, E, budget) <= tol)
      return [
        round
          ? { k: 'dot', x: r2(cx), y: r2(cy), r: r2((rx + ry) / 2), ink, ...base }
          : { k: 'oval', x: r2(cx), y: r2(cy), rx: r2(rx), ry: r2(ry), rot: r2(th / D2R), ink, ...base },
      ];
  }
  // petal: the tips are the farthest pair; the two chains between them are fitted as circular arcs
  const stride = Math.max(1, Math.ceil(n / 120));
  let ia = 0,
    ib = 0,
    far = -1;
  for (let i = 0; i < n; i += stride)
    for (let j = i + stride; j < n; j += stride) {
      const d = Math.hypot(poly[i][0] - poly[j][0], poly[i][1] - poly[j][1]);
      if (d > far) {
        far = d;
        ia = i;
        ib = j;
      }
    }
  if (!(far > 2)) return null;
  const P = poly[ia],
    Q = poly[ib],
    ux = -(Q[1] - P[1]) / far,
    uy = (Q[0] - P[0]) / far;
  const offs = (idx) => {
    let best = 0;
    for (const i of idx) {
      const o = (poly[i][0] - P[0]) * ux + (poly[i][1] - P[1]) * uy;
      if (Math.abs(o) > Math.abs(best)) best = o;
    }
    return best;
  };
  const chainA = [],
    chainB = [];
  for (let i = ia; i <= ib; i++) chainA.push(i);
  for (let i = ib; i <= ib + n - (ib - ia); i++) chainB.push(i % n);
  const oa = offs(chainA),
    ob = offs(chainB);
  const hi = Math.max(oa, ob),
    lo = Math.min(oa, ob);
  // shrink each sagitta a little in turn: a cubic bulges differently from the circle through its apex
  let bestDev = Infinity,
    best = null;
  for (const f1 of [1, 0.95, 0.9, 0.85, 0.8]) {
    for (const f2 of [1, 0.95, 0.9, 0.85, 0.8]) {
      const s1 = hi * f1,
        s2 = -lo * f2;
      const L1 = legPoints(P, Q, ux, uy, s1, 32),
        L2 = legPoints(Q, P, -ux, -uy, s2, 32);
      const dev = hausdorff(ring, [...L1, ...L2.slice(1)], budget);
      if (dev < bestDev) {
        bestDev = dev;
        best = { s1, s2 };
      }
      if (budget.ops < 0) return null;
    }
  }
  if (best && bestDev <= tol)
    return [
      {
        k: 'petal',
        x1: r2(P[0]),
        y1: r2(P[1]),
        x2: r2(Q[0]),
        y2: r2(Q[1]),
        s1: r2(best.s1),
        s2: r2(best.s2),
        ink,
        ...base,
      },
    ];
  // no single shape: peel outward arcs off as petal caps and triangulate the polygon that is left
  const pf = peelFill(poly, A, tol, budget);
  if (!pf) return null;
  const tris = triangulate(pf.rest);
  if (!tris.length || pf.caps.length + tris.length >= oldCount) return null;
  return [
    ...pf.caps.map(({ P, Q, s1, s2 }) => ({
      k: 'petal',
      x1: r2(P[0]),
      y1: r2(P[1]),
      x2: r2(Q[0]),
      y2: r2(Q[1]),
      s1: r2(s1),
      s2: r2(s2),
      ink,
      ...base,
    })),
    ...tris.map((t) => ({ k: 'tri', p: t.flat().map(r2), ink, ...base })),
  ];
}

// A polygon outline cut into straight runs and circular arcs. Each outward arc becomes a petal "cap" (a circular
// segment) on its chord, and what is left is the polygon through the run ends — a pie wedge is one triangle plus one
// cap, not a fan of triangles. Returns {caps, rest} or null when no arc is there, one bulges inward, or the budget ran out.
function peelFill(poly, area, tol, budget) {
  const n0 = poly.length;
  if (n0 < 4 || n0 > FIT.maxPts || budget.ops <= 0) return null;
  // start at the sharpest corner, so no run has to wrap around the seam
  let s0 = 0,
    sharp = -2;
  for (let i = 0; i < n0; i++) {
    const a = poly[(i + n0 - 1) % n0],
      b = poly[i],
      c = poly[(i + 1) % n0];
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      vx = c[0] - b[0],
      vy = c[1] - b[1];
    const d = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    const turn = d > 1e-9 ? 1 - (ux * vx + uy * vy) / d : 0; // 0 straight on .. 2 reversal
    if (turn > sharp) {
      sharp = turn;
      s0 = i;
    }
  }
  const pts = [];
  for (let k = 0; k <= n0; k++) pts.push(poly[(s0 + k) % n0]);
  const n = pts.length;
  const caps = [],
    rest = [pts[0]];
  let i = 0;
  while (i < n - 1) {
    let best = { j: i + 1, fit: { bar: true } };
    for (let j = i + 2; j < n; j++) {
      const f = runFit(pts, i, j, budget, tol, tol);
      if (!f || budget.ops < 0) break;
      best = { j, fit: f };
    }
    if (budget.ops < 0) return null;
    const P = pts[i],
      Q = pts[best.j];
    if (best.fit.arc) {
      const { cx, cy, r, a0, a1 } = best.fit.arc;
      if (Math.abs(a1 - a0) > 270) return null;
      const mid = ((a0 + a1) / 2) * D2R;
      const c = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
      const h =
        ((cx + r * Math.cos(mid) - (P[0] + Q[0]) / 2) * -(Q[1] - P[1]) +
          (cy + r * Math.sin(mid) - (P[1] + Q[1]) / 2) * (Q[0] - P[0])) /
        c;
      if (Math.abs(h) >= 0.05) {
        if (h * area > 0) return null; // bulges into the polygon: not a cap
        caps.push({ P, Q, s1: Math.max(h, 0), s2: Math.max(-h, 0) });
      }
    }
    rest.push(Q);
    i = best.j;
  }
  if (!caps.length) return null;
  rest.pop(); // the closing point repeats the first
  return { caps, rest };
}

// Circle through three points → {cx, cy, r} or null when they are collinear.
function circle3(a, b, c) {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < 1e-9) return null;
  const a2 = a[0] * a[0] + a[1] * a[1],
    b2 = b[0] * b[0] + b[1] * b[1],
    c2 = c[0] * c[0] + c[1] * c[1];
  const cx = (a2 * (b[1] - c[1]) + b2 * (c[1] - a[1]) + c2 * (a[1] - b[1])) / d,
    cy = (a2 * (c[0] - b[0]) + b2 * (a[0] - c[0]) + c2 * (b[0] - a[0])) / d;
  return { cx, cy, r: Math.hypot(a[0] - cx, a[1] - cy) };
}

// Does pts[i..j] lie on one straight chord, or one circular arc? → {bar:true} | {arc:{cx,cy,r,a0,a1}} | null.
function runFit(pts, i, j, budget, tolA, tolL) {
  budget.ops -= (j - i + 1) * 2;
  const P = pts[i],
    Q = pts[j];
  const cl = Math.hypot(Q[0] - P[0], Q[1] - P[1]);
  if (cl > 1e-6) {
    let ok = true;
    for (let k = i + 1; k < j && ok; k++) ok = segDist(pts[k][0], pts[k][1], P[0], P[1], Q[0], Q[1]) <= tolL;
    if (ok) return { bar: true };
  }
  const m = j - i;
  // through both ends and the middle, so chained arcs meet exactly; a (nearly) closed run uses thirds instead
  const loop = cl < 1;
  const b = loop ? pts[i + Math.floor(m / 3)] : pts[i + Math.floor(m / 2)];
  const c = loop ? pts[i + Math.floor((2 * m) / 3)] : Q;
  const C = circle3(P, b, c);
  if (!C || !(C.r > 0.05) || C.r > 300) return null;
  let sign = 0,
    total = 0,
    prev = Math.atan2(P[1] - C.cy, P[0] - C.cx);
  for (let k = i; k <= j; k++) {
    if (Math.abs(Math.hypot(pts[k][0] - C.cx, pts[k][1] - C.cy) - C.r) > tolA) return null;
    if (k === i) continue;
    const dx = pts[k][0] - pts[k - 1][0],
      dy = pts[k][1] - pts[k - 1][1],
      d = Math.hypot(dx, dy);
    if (d / 2 > C.r + 1e-9 || C.r - Math.sqrt(Math.max(0, C.r * C.r - (d * d) / 4)) > tolA) return null;
    const t = Math.atan2(pts[k][1] - C.cy, pts[k][0] - C.cx);
    let step = t - prev;
    step = Math.atan2(Math.sin(step), Math.cos(step)); // wrapped to (-pi, pi]
    if (Math.abs(step) < 1e-9) continue;
    if (sign === 0) sign = Math.sign(step);
    else if (Math.sign(step) !== sign) return null; // a kink back on itself
    total += step;
    prev = t;
  }
  if (Math.abs(total) > 2 * Math.PI + 0.02 || Math.abs(total) < 1e-4) return null;
  const a0 = Math.atan2(P[1] - C.cy, P[0] - C.cx);
  return { arc: { cx: C.cx, cy: C.cy, r: C.r, a0: a0 / D2R, a1: (a0 + total) / D2R } };
}

// A stroked polyline → bars and arcs. Greedy longest run that stays on one chord or one circle; used only when it
// needs fewer pieces than B1's simplified bar chain. `cap` is the stroke-linecap (or '' for the B1 default).
function strokePieces(pts, w, cap, ink, base, tol, budget) {
  const clean = [];
  for (const p of pts) {
    const q = clean.at(-1);
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6) clean.push(p);
  }
  const bars = (sp) => {
    const out = [];
    for (let i = 0; i + 1 < sp.length; i++)
      out.push({
        k: 'bar',
        x1: r2(sp[i][0]),
        y1: r2(sp[i][1]),
        x2: r2(sp[i + 1][0]),
        y2: r2(sp[i + 1][1]),
        w: r2(w),
        cap: cap || (sp.length > 2 ? 'round' : 'butt'),
        ink,
        ...base,
      });
    return out;
  };
  const old = bars(simplify(pts, tol));
  const n = clean.length;
  if (n < 3 || n > FIT.maxPts || old.length < 2 || budget.ops <= 0) return old;
  // never less faithful than the bars it replaces: an exact authored polyline keeps a tight tolerance, a flattened
  // curve (which the simplified bars already cut loosely) may be fitted as loosely as they were
  const devOld = hausdorff(clean, simplify(clean, tol), budget);
  if (!(devOld < Infinity)) return old;
  const tolA = Math.max(0.1, Math.min(FIT.arcTol, devOld * 0.5)),
    tolL = Math.max(0.1, Math.min(FIT.lineTol, devOld * 0.5));
  const runs = [];
  let i = 0;
  while (i < n - 1) {
    let best = { j: i + 1, fit: { bar: true } };
    for (let j = i + 2; j < n; j++) {
      const f = runFit(clean, i, j, budget, tolA, tolL);
      if (!f || budget.ops < 0) break;
      best = { j, fit: f };
    }
    runs.push({ i, ...best });
    i = best.j;
  }
  if (budget.ops < 0 || runs.length >= old.length) return old;
  return runs.map(({ i: a, j: b, fit }) => {
    if (fit.bar) {
      const bar = bars([clean[a], clean[b]])[0];
      bar.cap = cap || 'round';
      return bar;
    }
    const { cx, cy, r, a0, a1 } = fit.arc;
    if (Math.abs(a1 - a0) >= 359.5) return { k: 'ring', x: r2(cx), y: r2(cy), r: r2(r), w: r2(w), ink, ...base };
    return {
      k: 'arc',
      x: r2(cx),
      y: r2(cy),
      r: r2(r),
      a0: r3(a0),
      a1: r3(a1),
      w: r2(w),
      cap: cap || 'round',
      ink,
      ...base,
    };
  });
}

// stroke-dasharray → lengths in the 100 box, or null when the pattern cannot draw (empty, negative, non-finite, all
// zero or too small) or a stroke of `length` would need more than `room` dashes.
function dashPlan(raw, sc, length, room) {
  const dash = (raw || '')
    .split(/[\s,]+/)
    .filter(Boolean)
    .map(Number);
  if (!dash.length || !dash.every((d) => Number.isFinite(d) && d >= 0) || !dash.some((d) => d * sc > 1e-3)) return null;
  if (!Number.isFinite(length) || !(sc > 0)) return null;
  let minOn = Infinity; // a loop, not Math.min(...spread): a 200k-entry list overflows the stack
  let sum = 0;
  for (const d of dash) {
    if (d > 0 && d < minOn) minOn = d;
    sum += d;
  }
  if (!(length / (minOn * sc) <= room)) return null;
  // Every entry is a step of the walk, a zero-length one included: `0 0 0 0 0 0 0 0 0 1` costs ten steps a period. The
  // walk takes length / period periods, so its step count is bounded here, not only its count of non-zero dashes.
  const period = (dash.length % 2 ? 2 : 1) * sum * sc;
  if (!((length / period) * dash.length <= room)) return null;
  return dash.map((d) => d * sc);
}
// Walk a polyline laying out the pattern; each "on" stretch comes back as its own polyline. Bounded by `room`.
function dashRuns(pts, dash, room) {
  const runs = [];
  let di = 0,
    on = true,
    left = dash[0],
    cur = [pts[0]],
    guard = 0;
  for (let i = 0; i + 1 < pts.length && runs.length <= room; i++) {
    const [x0, y0] = pts[i],
      [x1, y1] = pts[i + 1],
      L = Math.hypot(x1 - x0, y1 - y0);
    let at = 0;
    while (L - at > left && guard++ < room * 4 + 64) {
      at += left;
      const p = [x0 + ((x1 - x0) * at) / L, y0 + ((y1 - y0) * at) / L];
      if (on) {
        cur.push(p);
        runs.push(cur);
        cur = [];
      } else cur = [p];
      on = !on;
      di++;
      left = dash[di % dash.length];
    }
    left -= L - at;
    if (on) cur.push([x1, y1]);
  }
  if (on && cur.length > 1 && runs.length <= room) runs.push(cur);
  return runs;
}
const pathLength = (pts) => {
  let L = 0;
  for (let i = 0; i + 1 < pts.length; i++) L += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
  return L;
};

// A stroke that hides a fill deviation under it: solid (no dasharray that could draw, however many dashes it needs) and
// fully opaque (opacity, fill-opacity, stroke-opacity all exactly 1, as numbers or percentages, and a colour with no alpha).
const alphaOf = (v) => {
  if (v === undefined) return 1;
  const t = String(v).trim();
  const n = parseFloat(t);
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?%$/i.test(t)
    ? n / 100
    : /^[+-]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)
      ? n
      : NaN;
};
const opaqueColour = (v) => {
  const t = String(v ?? '').trim();
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(t) || /^#[0-9a-f]{3}f$/i.test(t) || /^#[0-9a-f]{6}ff$/i.test(t)) return true;
  if (/^(rgb|hsl)a?\(/i.test(t))
    return !/[/]/.test(t) && (/^(rgb|hsl)\(/i.test(t) ? t.split(',').length <= 3 : /,\s*1(\.0*)?\s*\)$/.test(t));
  return /^(var\(--[\w-]+\)|[a-z]+)$/i.test(t) && !/^(transparent|none)$/i.test(t);
};
function solidOpaqueStroke(st) {
  const raw = (st['stroke-dasharray'] ?? '').trim();
  const dash =
    raw === '' || raw === 'none'
      ? []
      : raw
          .split(/[\s,]+/)
          .filter(Boolean)
          .map(Number);
  // SVG draws a list solid when it is empty or sums to zero; an invalid one is ignored (also solid)
  const solid = !dash.length || dash.some((d) => !Number.isFinite(d) || d < 0) || dash.every((d) => d === 0);
  return (
    solid &&
    opaqueColour(st.stroke) &&
    [st.opacity, st['fill-opacity'], st['stroke-opacity']].every((v) => alphaOf(v) === 1)
  );
}
/** Regular points round a circle or an ellipse, enough that the chord is out by under a third of a unit. */
const ROUND_POINTS = 48;
/**
 * #2980 — the outlines of a mark: one entry per drawn element, `{ filled, evenOdd, rings: [[[x, y], …], …] }`, in the mark's
 * own 100-unit box. Lines and open strokes have no inside and are left out. Pure; junk markup gives [].
 */
export function svgOutlines(svg) {
  if (typeof svg !== 'string') return [];
  const out = [];
  for (const { tag, a, st, m } of elements(svg)) {
    const filled = !!paintOf(st.fill);
    if (!filled && !paintOf(st.stroke)) continue;
    let rings = [];
    if (tag === 'circle' || tag === 'ellipse') {
      const rx = num(tag === 'circle' ? a.r : a.rx);
      const ry = num(tag === 'circle' ? a.r : a.ry);
      const ring = Array.from({ length: ROUND_POINTS }, (_, i) => {
        const t = (i / ROUND_POINTS) * Math.PI * 2;
        return ap(m, num(a.cx) + rx * Math.cos(t), num(a.cy) + ry * Math.sin(t));
      });
      rings = [ring];
    } else if (tag === 'rect') {
      const [x, y, w, h] = [num(a.x), num(a.y), num(a.width), num(a.height)];
      rings = [[ap(m, x, y), ap(m, x + w, y), ap(m, x + w, y + h), ap(m, x, y + h)]];
    } else if (tag === 'path') {
      rings = flattenPath(a.d || '')
        .filter((s) => filled || s.closed)
        .map((s) => s.pts.map(([x, y]) => ap(m, x, y)));
    } else if (tag === 'polygon' || (tag === 'polyline' && filled)) {
      const n = (a.points || '')
        .split(/[\s,]+/)
        .filter(Boolean)
        .map(Number);
      const pts = [];
      for (let i = 0; i + 1 < n.length; i += 2) pts.push(ap(m, n[i], n[i + 1]));
      rings = [pts];
    }
    rings = rings.filter((r) => r.length >= 3 && r.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
    if (rings.length) out.push({ filled, evenOdd: (a['fill-rule'] || '') === 'evenodd', rings });
  }
  return out;
}
<<<<<<< HEAD
/**
 * The lines of a mark in the order they are drawn, for GROW (gl/growMap.mjs): one entry per element,
 * `{ filled, stroked, closed, lines: [[[x, y], …], …] }`, in the mark's own 100-unit box. Open strokes are kept, unlike in
 * svgOutlines. Pure; junk markup gives [].
 */
export function svgStrokes(svg) {
  if (typeof svg !== 'string') return [];
  const out = [];
  for (const { tag, a, st, m } of elements(svg)) {
    const filled = tag !== 'line' && !!paintOf(st.fill);
    const stroked = !!paintOf(st.stroke);
    if (!filled && !stroked) continue;
    let lines = [];
    let closed = false;
    if (tag === 'circle' || tag === 'ellipse') {
      const rx = num(tag === 'circle' ? a.r : a.rx);
      const ry = num(tag === 'circle' ? a.r : a.ry);
      closed = true;
      lines = [
        Array.from({ length: ROUND_POINTS + 1 }, (_, i) => {
          const t = (i / ROUND_POINTS) * Math.PI * 2;
          return ap(m, num(a.cx) + rx * Math.cos(t), num(a.cy) + ry * Math.sin(t));
        }),
      ];
    } else if (tag === 'rect') {
      const [x, y, w, h] = [num(a.x), num(a.y), num(a.width), num(a.height)];
      closed = true;
      lines = [[ap(m, x, y), ap(m, x + w, y), ap(m, x + w, y + h), ap(m, x, y + h), ap(m, x, y)]];
    } else if (tag === 'line') {
      lines = [[ap(m, num(a.x1), num(a.y1)), ap(m, num(a.x2), num(a.y2))]];
    } else if (tag === 'path') {
      const subs = flattenPath(a.d || '');
      closed = subs.length > 0 && subs.every((s) => s.closed);
      lines = subs.map((s) => s.pts.map(([x, y]) => ap(m, x, y)));
    } else if (tag === 'polygon' || tag === 'polyline') {
      const n = (a.points || '')
        .split(/[\s,]+/)
        .filter(Boolean)
        .map(Number);
      const pts = [];
      for (let i = 0; i + 1 < n.length; i += 2) pts.push(ap(m, n[i], n[i + 1]));
      closed = tag === 'polygon';
      if (closed && pts.length) pts.push(pts[0]);
      lines = [pts];
    }
    lines = lines.filter((l) => l.length >= 2 && l.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
    if (lines.length) out.push({ filled, stroked, closed, lines });
  }
  return out;
}
=======
>>>>>>> origin/main
export function decomposeSvg(svg, { tol = 0.6 } = {}) {
  const pieces = [];
  if (typeof svg !== 'string') return pieces;
  const budget = { ops: FIT.ops };
  for (const { tag, a, st, m } of elements(svg)) {
    if (pieces.length >= FIT.maxPieces) break;
    let room = FIT.maxDashes; // dash pieces this element may still draw
    const fill = paintOf(st.fill),
      stroke = paintOf(st.stroke),
      sc = mscale(m);
    const w = num(st['stroke-width'], 1) * sc;
    const op = num(st.opacity, 1) * num(st['fill-opacity'], 1);
    const base = op < 1 ? { o: r2(op) } : {};
    if (tag === 'circle' || tag === 'ellipse') {
      const [cx, cy] = ap(m, num(a.cx), num(a.cy));
      const rx = (tag === 'circle' ? num(a.r) : num(a.rx)) * Math.hypot(m[0], m[1]);
      const ry = (tag === 'circle' ? num(a.r) : num(a.ry)) * Math.hypot(m[2], m[3]);
      const rot = (Math.atan2(m[1], m[0]) * 180) / Math.PI;
      const round = Math.abs(rx - ry) < 0.05 * Math.max(rx, ry);
      if (fill)
        pieces.push(
          round
            ? { k: 'dot', x: r2(cx), y: r2(cy), r: r2(rx), ink: fill, ...base }
            : { k: 'oval', x: r2(cx), y: r2(cy), rx: r2(rx), ry: r2(ry), rot: r2(rot), ink: fill, ...base },
        );
      // a dash pattern only draws when it is finite, non-negative and not tiny, and the ring is finite and would
      // need at most FIT.maxDashes dashes — anything else (negative, NaN, a huge r) would never finish walking it
      const dashes = stroke && round ? dashPlan(st['stroke-dasharray'], sc, 2 * Math.PI * rx, room) : null;
      const ringDash = dashes ? dashes.map(r3) : null; // what the record would hold, rounded
      // one ring piece when the field fits: at most 8 entries, each 0-100. The sanitizer also wants one entry above 0.01;
      // a pattern finer than that is sub-pixel (it reads as a solid stroke), so the ring is emitted solid, as the
      // sanitizer would leave it, rather than as thousands of specks.
      if (ringDash && ringDash.length <= DASH_MAX_ENTRIES && ringDash.every((d) => d <= DASH_MAX_VALUE)) {
        // one dashed ring: SVG dashes a circle from 3 o'clock clockwise, which is where the kit's dashed ring starts,
        // so the pattern needs no offset (no asset sets stroke-dashoffset). Butt caps, as the per-dash arcs had.
        pieces.push({
          k: 'ring',
          x: r2(cx),
          y: r2(cy),
          r: r2(rx),
          w: r2(w),
          ...(ringDash.some((d) => d > DASH_MIN_ON) ? { dash: ringDash } : {}),
          ink: stroke,
          ...base,
        });
      } else if (dashes) {
        const C = 2 * Math.PI * rx;
        let t = 0,
          on = true,
          di = 0;
        while (t < C - 1e-6) {
          const t2 = Math.min(C, t + dashes[di % dashes.length]);
          if (on)
            pieces.push({
              k: 'arc',
              x: r2(cx),
              y: r2(cy),
              r: r2(rx),
              a0: r3(t / rx / D2R),
              a1: r3(t2 / rx / D2R),
              w: r2(w),
              cap: 'butt',
              ink: stroke,
              ...base,
            });
          t = t2;
          on = !on;
          di++;
        }
      } else if (stroke)
        pieces.push(
          round
            ? { k: 'ring', x: r2(cx), y: r2(cy), r: r2(rx), w: r2(w), ink: stroke, ...base }
            : {
                k: 'ovalRing',
                x: r2(cx),
                y: r2(cy),
                rx: r2(rx),
                ry: r2(ry),
                rot: r2(rot),
                w: r2(w),
                ink: stroke,
                ...base,
              },
        );
    } else if (tag === 'rect') {
      const x = num(a.x),
        y = num(a.y),
        W = num(a.width),
        H = num(a.height);
      const [cx, cy] = ap(m, x + W / 2, y + H / 2);
      const rot = (Math.atan2(m[1], m[0]) * 180) / Math.PI;
      const pw = W * Math.hypot(m[0], m[1]),
        ph = H * Math.hypot(m[2], m[3]),
        rr = num(a.rx ?? a.ry, 0) * sc;
      if (fill)
        pieces.push({
          k: 'block',
          x: r2(cx),
          y: r2(cy),
          w: r2(pw),
          h: r2(ph),
          rot: r2(rot),
          ...(rr ? { rr: r2(rr) } : {}),
          ink: fill,
          ...base,
        });
      if (stroke)
        pieces.push({
          k: 'frame',
          x: r2(cx),
          y: r2(cy),
          w: r2(pw),
          h: r2(ph),
          rot: r2(rot),
          sw: r2(w),
          ...(rr ? { rr: r2(rr) } : {}),
          ink: stroke,
          ...base,
        });
    } else if (tag === 'line') {
      const [x1, y1] = ap(m, num(a.x1), num(a.y1)),
        [x2, y2] = ap(m, num(a.x2), num(a.y2));
      if (stroke) {
        const dashes = dashPlan(st['stroke-dasharray'], sc, Math.hypot(x2 - x1, y2 - y1), room);
        if (dashes) {
          const runs = dashRuns(
            [
              [x1, y1],
              [x2, y2],
            ],
            dashes,
            room,
          );
          for (const r of runs)
            pieces.push(...strokePieces(r, w, st['stroke-linecap'] || 'butt', stroke, base, tol, budget));
        } else
          pieces.push({
            k: 'bar',
            x1: r2(x1),
            y1: r2(y1),
            x2: r2(x2),
            y2: r2(y2),
            w: r2(w),
            cap: st['stroke-linecap'] || 'butt',
            ink: stroke,
            ...base,
          });
      }
    } else if (tag === 'path' || tag === 'polygon' || tag === 'polyline') {
      let subs;
      let subsTri; // the same subpaths flattened coarsely, for the triangle fallback only
      if (tag === 'path') {
        subs = flattenPath(a.d || '');
        subsTri = /[Aa]/.test(a.d || '') ? flattenPath(a.d || '', ARC_STEP_TRI) : subs;
      } else {
        const n = (a.points || '')
          .split(/[\s,]+/)
          .filter(Boolean)
          .map(Number);
        const pts = [];
        for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]);
        if (tag === 'polygon' && pts.length) pts.push(pts[0]);
        subs = subsTri = [{ pts, closed: tag === 'polygon' }];
      }
      for (let si = 0; si < subs.length; si++) {
        if (pieces.length >= FIT.maxPieces) break;
        const s = subs[si];
        const pts = s.pts.map(([x, y]) => ap(m, x, y));
        if (fill && pts.length >= 3) {
          const poly =
            pts.length > 3 && Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 1e-6
              ? pts.slice(0, -1)
              : pts;
          // the triangle fallback (and the count a fit must beat) comes from the coarse outline: 15 degree arcs
          const triPts = subsTri === subs ? pts : subsTri[si].pts.map(([x, y]) => ap(m, x, y));
          const oldTris = triangulate(simplify(triPts, tol * 0.5));
          // a stroke over the outline hides a fill deviation up to half its width, but only a solid, opaque one:
          // a dashed or translucent stroke lets the deviation show through its gaps
          const hidden = stroke && solidOpaqueStroke(st);
          const fit = fitFill(
            poly,
            fill,
            base,
            budget,
            hidden ? Math.max(FIT.fillTol, w / 2 - 0.05) : FIT.fillTol,
            oldTris.length,
          );
          if (fit) pieces.push(...fit);
          else for (const t of oldTris) pieces.push({ k: 'tri', p: t.flat().map(r2), ink: fill, ...base });
        }
        if (stroke) {
          const dashes = dashPlan(st['stroke-dasharray'], sc, pathLength(pts), room);
          if (dashes) {
            const runs = dashRuns(pts, dashes, room);
            room -= runs.length;
            for (const r of runs)
              pieces.push(...strokePieces(r, w, st['stroke-linecap'] || 'butt', stroke, base, tol, budget));
          } else pieces.push(...strokePieces(pts, w, st['stroke-linecap'] || '', stroke, base, tol, budget));
        }
      }
    }
  }
  if (pieces.length > FIT.maxPieces) pieces.length = FIT.maxPieces;
  return pieces;
}
