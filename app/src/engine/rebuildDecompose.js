// engine/rebuildDecompose.js — B1 (#2630, spec docs/design/rebuild-spec.md §3): one library SVG fragment (100-unit box)
// → kc-rebuild/1 pieces (dot, ring, oval, ovalRing, block, frame, bar, tri). Ported from the prototype
// studio/assetRebuild/decompose.mjs (docs/design/stage-reachability-audit-2026-11-30.md §3): group transforms,
// curves flattened + simplified, dashed rings, filled paths ear-clipped.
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
function flattenPath(d) {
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
      for (const [px, py] of arcPoints(x, y, rx0, ry0, rot, large, sweep, x2, y2)) push(px, py);
      x = x2;
      y = y2;
      lcx = lqx = null;
    } else {
      i++;
    }
  }
  return subs.filter((s) => s.pts.length >= 2);
}
function arcPoints(x1, y1, rx, ry, phi, fa, fs, x2, y2) {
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
  const n = Math.max(4, Math.ceil(Math.abs(dt) / (Math.PI / 12))),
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
export function decomposeSvg(svg, { tol = 0.6 } = {}) {
  const pieces = [];
  if (typeof svg !== 'string') return pieces;
  for (const { tag, a, st, m } of elements(svg)) {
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
      const dash = (st['stroke-dasharray'] || '')
        .split(/[\s,]+/)
        .filter(Boolean)
        .map(Number);
      // a dash pattern only draws when every entry is finite and non-negative, some entry is positive, and the
      // ring is finite — anything else (negative, NaN, a huge r) would never finish walking the circumference
      const dashOk = dash.length && dash.every((d) => Number.isFinite(d) && d >= 0) && dash.some((d) => d * sc > 1e-3);
      const dashBars = dashOk ? (2 * Math.PI * rx) / (Math.min(...dash.filter((d) => d > 0)) * sc) : Infinity;
      if (stroke && round && dashOk && Number.isFinite(rx) && dashBars <= 4096) {
        const C = 2 * Math.PI * rx;
        let t = 0,
          on = true,
          di = 0;
        while (t < C - 1e-6) {
          const len = dash[di % dash.length] * sc;
          const t2 = Math.min(C, t + len);
          if (on) {
            const seg = Math.max(1, Math.ceil((t2 - t) / rx / (Math.PI / 18)));
            for (let k = 0; k < seg; k++) {
              const a0 = (t + ((t2 - t) * k) / seg) / rx,
                a1 = (t + ((t2 - t) * (k + 1)) / seg) / rx;
              pieces.push({
                k: 'bar',
                x1: r2(cx + rx * Math.cos(a0)),
                y1: r2(cy + rx * Math.sin(a0)),
                x2: r2(cx + rx * Math.cos(a1)),
                y2: r2(cy + rx * Math.sin(a1)),
                w: r2(w),
                cap: 'butt',
                ink: stroke,
                ...base,
              });
            }
          }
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
      if (stroke)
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
    } else if (tag === 'path' || tag === 'polygon' || tag === 'polyline') {
      let subs;
      if (tag === 'path') subs = flattenPath(a.d || '');
      else {
        const n = (a.points || '')
          .split(/[\s,]+/)
          .filter(Boolean)
          .map(Number);
        const pts = [];
        for (let i = 0; i + 1 < n.length; i += 2) pts.push([n[i], n[i + 1]]);
        if (tag === 'polygon' && pts.length) pts.push(pts[0]);
        subs = [{ pts, closed: tag === 'polygon' }];
      }
      for (const s of subs) {
        const pts = s.pts.map(([x, y]) => ap(m, x, y));
        if (fill && pts.length >= 3)
          for (const t of triangulate(simplify(pts, tol * 0.5)))
            pieces.push({ k: 'tri', p: t.flat().map(r2), ink: fill, ...base });
        if (stroke) {
          const sp = simplify(pts, tol);
          for (let i = 0; i + 1 < sp.length; i++)
            pieces.push({
              k: 'bar',
              x1: r2(sp[i][0]),
              y1: r2(sp[i][1]),
              x2: r2(sp[i + 1][0]),
              y2: r2(sp[i + 1][1]),
              w: r2(w),
              cap: st['stroke-linecap'] || (sp.length > 2 ? 'round' : 'butt'),
              ink: stroke,
              ...base,
            });
        }
      }
    }
  }
  return pieces;
}
