// stageMeasures.mjs — the three things INTERLOCK judges a stage by (#3023, spec §6). Pure.
//
//   fit       do neighbours meet, or do they float and pile up?
//   morph     does one family give way to another across the stage, step by step?
//   ground    has the empty part a shape of its own, or is it only what was left over?
//
// Each is 0..1, read from where the marks stand: the finished items of engine/buildPlacements.js, or anything with
// `x`, `y`, `scale`, `scaleY`, `alpha` and `asset`. No picture is needed, so a candidate can be read before it is drawn.
// The same marks always give the same numbers, whatever order they come in.

/** Marks are drawn on a 100-unit box; most drawings fill about this much of it (engine/interlock.mjs takes the same). */
const HALF = 50 * 0.9;
/** A mark this faint is not seen. */
const SEEN = 0.08;

const clamp01 = (v) => Math.min(1, Math.max(0, v));
/** 0 at `lo`, 1 at `hi`, straight between. */
const ramp = (v, lo, hi) => clamp01((v - lo) / (hi - lo));

/** The marks that count: seen, with a size, and at least partly on the stage. */
function marksOf(items, w, h) {
  const out = [];
  for (const it of items ?? []) {
    const r = HALF * Math.sqrt(Math.abs((it.scale ?? 1) * (it.scaleY ?? it.scale ?? 1)));
    if (!(r > 0) || (it.alpha ?? 1) < SEEN || !Number.isFinite(it.x + it.y)) continue;
    if (it.x + r < 0 || it.y + r < 0 || it.x - r > w || it.y - r > h) continue;
    out.push({ x: it.x, y: it.y, r, seen: clamp01(it.alpha ?? 1), family: it.asset?.category ?? it.asset?.id ?? '' });
  }
  return out;
}

// ── fit ──────────────────────────────────────────────────────────────────────────────────────────────────

/** Edges this close have met, and this far off they have nothing to do with each other: shares of the two sizes. */
const MET = 0.06;
const STRANGER = 0.45;

/**
 * How well neighbours meet. For each mark, how far its nearest neighbour's edge is from its own: 1 when they meet, falling to 0
 * when they are strangers or lie on top of each other. Then the average, by size, so that a crumb counts as a crumb.
 */
function fitOf(marks) {
  if (marks.length < 2) return 0;
  const big = marks.reduce((m, a) => Math.max(m, a.r), 0);
  const cell = 2 * big * (1 + STRANGER);
  const net = new Map();
  const keyOf = (cx, cy) => cx * 65536 + cy;
  marks.forEach((m) => {
    const key = keyOf(Math.floor(m.x / cell), Math.floor(m.y / cell));
    if (net.has(key)) net.get(key).push(m);
    else net.set(key, [m]);
  });
  let [met, all] = [0, 0];
  for (const m of marks) {
    let near = Infinity; // signed: below 0 they overlap
    const [cx, cy] = [Math.floor(m.x / cell), Math.floor(m.y / cell)];
    for (let a = cx - 1; a <= cx + 1; a++)
      for (let b = cy - 1; b <= cy + 1; b++)
        for (const o of net.get(keyOf(a, b)) ?? []) {
          if (o === m) continue;
          near = Math.min(near, Math.hypot(o.x - m.x, o.y - m.y) / (o.r + m.r) - 1);
        }
    met += m.r * (1 - ramp(Math.abs(near), MET, STRANGER));
    all += m.r;
  }
  return met / all;
}

// ── morph ────────────────────────────────────────────────────────────────────────────────────────────────

const STRIPS = 6;
/** The directions a change can run in: eight ways across the stage, and out from the middle. */
const AXES = [
  ...Array.from({ length: 8 }, (_, k) => {
    const [ux, uy] = [Math.cos((k * Math.PI) / 8), Math.sin((k * Math.PI) / 8)];
    return (m) => m.x * ux + m.y * uy;
  }),
  (m, w, h) => Math.hypot(m.x / w - 0.5, m.y / h - 0.5),
];

/** One direction: the marks in strips of equal count, families in the order they appear, how clearly the strips climb, and how evenly. */
function climb(marks, at) {
  const line = marks
    .map((m) => ({ t: at(m), family: m.family }))
    .sort((a, b) => a.t - b.t || (a.family < b.family ? -1 : 1));
  const sum = new Map();
  for (const m of line) {
    const s = sum.get(m.family) ?? { n: 0, t: 0 };
    s.n++;
    s.t += m.t;
    sum.set(m.family, s);
  }
  // a family with a mark or two is a guest, not a step
  const guests = Math.max(2, marks.length * 0.05);
  const cast = [...sum]
    .filter(([, s]) => s.n > guests)
    .sort((a, b) => a[1].t / a[1].n - b[1].t / b[1].n || (a[0] < b[0] ? -1 : 1));
  if (cast.length < 2) return { clear: 0, even: 0 };
  const rank = new Map(cast.map(([f], i) => [f, i / (cast.length - 1)]));
  const own = line.filter((m) => rank.has(m.family));
  const strip = Array.from({ length: STRIPS }, (_, s) => {
    const part = own.slice(Math.floor((s * own.length) / STRIPS), Math.floor(((s + 1) * own.length) / STRIPS));
    return part.reduce((a, m) => a + rank.get(m.family), 0) / Math.max(1, part.length);
  });
  let [up, down, most] = [0, 0, 0];
  for (let s = 1; s < STRIPS; s++) {
    const d = strip[s] - strip[s - 1];
    if (d > 0) up += d;
    else down -= d;
    most = Math.max(most, d);
  }
  const whole = strip[STRIPS - 1] - strip[0];
  if (whole <= 0) return { clear: 0, even: 0 };
  const steady = clamp01((up - 2 * down) / up);
  const even = 1 - ramp(most / whole, 0.5, 1); // all of it in one step is a border, not a change
  return { clear: whole * steady, even: ramp(whole, 0.3, 0.8) * steady * even };
}

/** The share of marks with a stranger among their four nearest: where two families have grown into each other. */
function mingled(marks) {
  let mixed = 0;
  for (const m of marks) {
    const near = [Infinity, Infinity, Infinity, Infinity];
    const who = ['', '', '', ''];
    for (const o of marks) {
      if (o === m) continue;
      let d = (o.x - m.x) ** 2 + (o.y - m.y) ** 2;
      let f = o.family;
      for (let k = 0; k < 4 && d < Infinity; k++)
        if (d < near[k]) {
          [near[k], d] = [d, near[k]];
          [who[k], f] = [f, who[k]];
        }
    }
    if (who.some((f, k) => near[k] < Infinity && f !== m.family)) mixed++;
  }
  return mixed / marks.length;
}

/** How evenly one family of marks turns into the next, in the direction where it shows most. */
function morphOf(marks, w, h) {
  if (marks.length < STRIPS * 3) return 0; // too few to make a step of
  // read it along the direction it runs in: seen from the side, a hard border would look like a slow change
  const best = AXES.map((axis) => climb(marks, (m) => axis(m, w, h))).reduce((a, b) =>
    b.clear > a.clear + 1e-9 ? b : a,
  );
  if (!(best.even > 0)) return 0;
  // a clean border, or two, has a row of marks on each side that see strangers; a change has more
  const border = 3.2 / Math.sqrt(marks.length);
  return best.even * ramp(mingled(marks), border, border + 0.25);
}

// ── ground ───────────────────────────────────────────────────────────────────────────────────────────────

const ROWS = 40;

/** How much of each cell the marks cover, 0..1, a faint one less, on a net of about 40 rows. */
function coverage(marks, w, h) {
  const size = h / ROWS;
  const cols = Math.max(1, Math.round(w / size));
  const net = new Float32Array(cols * ROWS);
  for (const m of marks) {
    const [x0, x1] = [Math.max(0, Math.floor((m.x - m.r) / size)), Math.min(cols - 1, Math.floor((m.x + m.r) / size))];
    const [y0, y1] = [Math.max(0, Math.floor((m.y - m.r) / size)), Math.min(ROWS - 1, Math.floor((m.y + m.r) / size))];
    for (let cy = y0; cy <= y1; cy++)
      for (let cx = x0; cx <= x1; cx++) {
        const d = Math.hypot((cx + 0.5) * size - m.x, (cy + 0.5) * size - m.y);
        // a crumb smaller than a cell covers its share of it
        const share = m.r < size / 2 ? (Math.PI * m.r * m.r) / (size * size) : clamp01((m.r - d) / size + 0.5);
        net[cy * cols + cx] = Math.min(1, net[cy * cols + cx] + share * m.seen);
      }
  }
  return { net, cols, size };
}

/** The mean over a square of `2 * reach + 1` cells; off the stage counts as nothing and takes no part. */
function smooth(net, cols, reach) {
  const pass = (src, step, len, lines, lineStep) => {
    const out = new Float32Array(src.length);
    for (let l = 0; l < lines; l++) {
      let [sum, n] = [0, 0];
      const at = (i) => src[l * lineStep + i * step];
      for (let i = 0; i < Math.min(len, reach); i++) [sum, n] = [sum + at(i), n + 1];
      for (let i = 0; i < len; i++) {
        if (i + reach < len) [sum, n] = [sum + at(i + reach), n + 1];
        if (i - reach > 0) [sum, n] = [sum - at(i - reach - 1), n - 1];
        out[l * lineStep + i * step] = sum / n;
      }
    }
    return out;
  };
  return pass(pass(net, 1, cols, ROWS, cols), cols, ROWS, cols, 1);
}

/** Connected parts of the cells where `inside` holds: `{ cells, edge, rim, at }`: how many, how much of the outline is frame, how much is marks, and which cells. */
function parts(inside, cols) {
  const seen = new Uint8Array(inside.length);
  const out = [];
  for (let s = 0; s < inside.length; s++) {
    if (!inside[s] || seen[s]) continue;
    const part = { cells: 0, edge: 0, rim: 0, at: [] };
    const todo = [s];
    seen[s] = 1;
    while (todo.length) {
      const c = todo.pop();
      const [x, y] = [c % cols, Math.floor(c / cols)];
      part.cells++;
      part.at.push(c);
      for (const [nx, ny] of [
        [x - 1, y],
        [x + 1, y],
        [x, y - 1],
        [x, y + 1],
      ]) {
        if (nx < 0 || ny < 0 || nx >= cols || ny >= ROWS) {
          part.edge++;
          continue;
        }
        const o = ny * cols + nx;
        if (!inside[o]) part.rim++;
        else if (!seen[o]) {
          seen[o] = 1;
          todo.push(o);
        }
      }
    }
    out.push(part);
  }
  return out;
}

/**
 * How plain the outline of one part is, 0..1: 1 for a disc, a square or a column, 0 for a gap that winds between marks. An island
 * inside it belongs to it, so a ring of empty room is as plain as a disc.
 */
function plainness(at, cols) {
  // the part on a net with a cell of room around it; what the outside cannot reach is inside
  const [cw, ch] = [cols + 2, ROWS + 2];
  const kind = new Uint8Array(cw * ch); // 1 the part, 2 outside
  for (const c of at) kind[(Math.floor(c / cols) + 1) * cw + (c % cols) + 1] = 1;
  const todo = [0];
  kind[0] = 2;
  let [out, rim] = [1, 0];
  while (todo.length) {
    const c = todo.pop();
    const x = c % cw;
    for (const o of [x > 0 ? c - 1 : -1, x < cw - 1 ? c + 1 : -1, c - cw, c + cw]) {
      if (o < 0 || o >= kind.length) continue;
      if (kind[o] === 1) rim++;
      else if (!kind[o]) {
        kind[o] = 2;
        out++;
        todo.push(o);
      }
    }
  }
  return ramp((4 * Math.PI * (kind.length - out)) / rim ** 2, 0.15, 0.32);
}

/**
 * How much of a shape the empty part has. A clear one is held by the marks around it, is far emptier than they are, is one piece
 * and not crumbs, and has a plain outline. Room that only runs off the edge of the stage is margin, not a shape.
 */
function groundOf(marks, w, h) {
  if (marks.length < 3) return 0;
  const { net, cols, size: cell } = coverage(marks, w, h);
  // the gaps between single marks are not the ground: look past one mark
  const mid = marks.map((m) => m.r).sort((a, b) => a - b)[marks.length >> 1];
  const field = smooth(net, cols, Math.min(6, Math.max(1, Math.round(mid / cell))));
  const order = Float32Array.from(field).sort();
  const full = order[Math.floor(order.length * 0.8)];
  if (!(full > 0.05)) return 0;
  const empty = Uint8Array.from(field, (v) => (v < full * 0.4 ? 1 : 0));
  const held = parts(empty, cols)
    .map((p) => ({ ...p, held: ramp(p.rim / (p.rim + p.edge), 0.55, 0.85) }))
    .filter((p) => p.held > 0);
  const all = held.reduce((a, p) => a + p.cells, 0);
  let best = 0;
  for (const p of held) {
    const size = ramp(p.cells / empty.length, 0.015, 0.08);
    if (size > 0) best = Math.max(best, size * p.held * ramp(p.cells / all, 0.2, 0.7) * plainness(p.at, cols));
  }
  return best;
}

/** The three measures of a stage, each 0..1. `w`, `h`: the stage the marks stand on. */
export function stageMeasures(items, { w, h }) {
  const marks = marksOf(items, w, h);
  return { fit: fitOf(marks), morph: morphOf(marks, w, h), ground: groundOf(marks, w, h) };
}

export const STAGE_MEASURES = Object.freeze(['fit', 'morph', 'ground']);
