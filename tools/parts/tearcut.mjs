// knee-tears step 2A (dev tool): geometry helpers for pre-made meniscal tears (tools/parts/tears.mjs). Millimetres, knee frame
// (+x medial, +y up the tibia, +z front). Prints nothing.
//  - plateauFrame: the meniscus's own plane (least-squares: its thinnest direction = "up" n) and in-plane axes.
//  - meniscusChart: polar map of a meniscus in that plane around its centre: inner rim r_in(φ), outer rim r_out(φ), the C from
//    the posterior horn tip (s = 0) to the anterior horn tip (s = 1); point(φ, ρ) (ρ 0 = free inner edge, 1 = periphery).
//  - slitCut: cuts a closed triangle mesh along a VERTICAL cut surface (a curve in the plane extruded along n) where slit(a)
//    is true; the original triangles are kept (only those the cut crosses are split); the two lips get their own vertices
//    along the cut; each lip gets a torn face (cap) filled with a fine grid; the cut ends inside the meniscus at a crack front
//    shared by both lips, so the result is still one closed surface.
//  - fray: fibrous torn faces (radial tear: fibre ends sticking out; longitudinal: ridges along the fibres), a slightly
//    ragged edge line.
// knee-tears step 2B: the cut surface may also be HORIZONTAL (a sheet at mid-height: horizontal cleavage). cut.slit(a, b) gets
// the height-coordinate b too (a 2-D slit region on the sheet), and cut.front(A, B, h) (optional) gives the crack front's
// points between two crack tips (default: a straight line in (a, b)).
import cdt2d from 'cdt2d';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const V3 = { sub, add, mul, dot, crs, nrm };

/** Eigen-decomposition of a symmetric 3×3 (Jacobi). Returns { val: [3], vec: [[3] × 3] } (vec[k] = eigenvector k). */
function eig3(A) {
  const a = A.map(r => r.slice()), v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let it = 0; it < 60; it++) {
    let p = 0, q = 1;
    if (Math.abs(a[0][2]) > Math.abs(a[p][q])) { p = 0; q = 2; }
    if (Math.abs(a[1][2]) > Math.abs(a[p][q])) { p = 1; q = 2; }
    if (Math.abs(a[p][q]) < 1e-14) break;
    const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
    const c = 1 / Math.sqrt(t * t + 1), s = t * c;
    for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = c * x - s * y; a[k][q] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = c * x - s * y; a[q][k] = s * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = c * x - s * y; v[k][q] = s * x + c * y; }
  }
  return { val: [a[0][0], a[1][1], a[2][2]], vec: [0, 1, 2].map(k => [v[0][k], v[1][k], v[2][k]]) };
}

/** The meniscus plane: o (centroid), n (up, its thinnest direction, toward +y), ex (≈ +x in the plane), ez = ex × n (≈ +z). */
export function plateauFrame(P) {
  const n = P.length / 3, o = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) o[c] += P[3 * i + c] / n;
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < n; i++) { const d = [P[3 * i] - o[0], P[3 * i + 1] - o[1], P[3 * i + 2] - o[2]]; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r][c] += d[r] * d[c] / n; }
  const e = eig3(C), k = e.val.indexOf(Math.min(...e.val));
  let up = nrm(e.vec[k]); if (up[1] < 0) up = mul(up, -1);
  const ex = nrm(sub([1, 0, 0], mul(up, up[0]))), ez = crs(ex, up);
  const f = { o, n: up, ex, ez };
  f.to2 = p => { const d = sub(p, o); return [dot(d, ex), dot(d, ez)]; };   // plane coordinates (u ≈ x, v ≈ z)
  f.h = p => dot(sub(p, o), up);                                             // height above the plane
  f.to3 = (u, v, h) => add(add(add(o, mul(ex, u)), mul(ez, v)), mul(up, h));
  f.dir3 = (du, dv) => add(mul(ex, du), mul(ez, dv));
  return f;
}

/** Polar map of a meniscus in its plane (see the top of the file). */
export function meniscusChart(P, f) {
  const n = P.length / 3, U = [];
  let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (let i = 0; i < n; i++) { const q = f.to2([P[3 * i], P[3 * i + 1], P[3 * i + 2]]); U.push(q); lo = [Math.min(lo[0], q[0]), Math.min(lo[1], q[1])]; hi = [Math.max(hi[0], q[0]), Math.max(hi[1], q[1])]; }
  const c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2], NB = 360, rin = new Array(NB).fill(Infinity), rout = new Array(NB).fill(-Infinity);
  for (const q of U) {
    const r = Math.hypot(q[0] - c[0], q[1] - c[1]), b = ((Math.floor(Math.atan2(q[1] - c[1], q[0] - c[0]) * 180 / Math.PI) % NB) + NB) % NB;
    rin[b] = Math.min(rin[b], r); rout[b] = Math.max(rout[b], r);
  }
  // the opening of the C = the longest run of empty bins
  let best = [0, 0];
  for (let b = 0; b < NB; b++) {
    if (Number.isFinite(rin[b]) || Number.isFinite(rin[(b + NB - 1) % NB])) continue;
    let L = 0; while (L < NB && !Number.isFinite(rin[(b + L) % NB])) L++;
    if (L > best[1]) best = [b, L];
  }
  const first = (best[0] + best[1]) % NB, span = NB - best[1];   // first filled bin after the gap; the C covers `span` bins
  // a few empty bins inside the C (sparse vertices): take the nearest filled bins' values
  for (let i = 0; i < span; i++) {
    const b = (first + i) % NB; if (Number.isFinite(rin[b])) continue;
    let lo = i - 1, hi = i + 1;
    while (lo >= 0 && !Number.isFinite(rin[(first + lo) % NB])) lo--;
    while (hi < span && !Number.isFinite(rin[(first + hi) % NB])) hi++;
    const L = lo >= 0 ? (first + lo) % NB : null, H = hi < span ? (first + hi) % NB : null;
    const t = L !== null && H !== null ? (i - lo) / (hi - lo) : L !== null ? 0 : 1, l = L ?? H, h = H ?? L;
    rin[b] = rin[l] * (1 - t) + rin[h] * t; rout[b] = rout[l] * (1 - t) + rout[h] * t;
  }
  // smooth the rims along the C (bins next to the tips are partly filled: they keep their own values)
  const sm = (arr, i) => { let s = 0, w = 0; for (let k = -4; k <= 4; k++) { const j = i + k; if (j < 0 || j >= span) continue; s += arr[(first + j) % NB]; w++; } return s / w; };
  const RIN = [], ROUT = [];
  for (let i = 0; i < span; i++) { RIN.push(sm(rin, i)); ROUT.push(sm(rout, i)); }
  const deg = Math.PI / 180, phi0 = first * deg;                   // angle of bin 0 of the C (start edge)
  const rimAt = (arr, phi) => {                                    // phi: radians measured from phi0 along the C (0..span°)
    const x = Math.min(span - 1, Math.max(0, phi / deg - 0.5)), i = Math.floor(x), t = x - i;
    return arr[i] * (1 - t) + arr[Math.min(span - 1, i + 1)] * t;
  };
  // which end is posterior (lower v = further back)?
  const tipA = [c[0] + Math.cos(phi0 + 2 * deg) * (RIN[2] + ROUT[2]) / 2, c[1] + Math.sin(phi0 + 2 * deg) * (RIN[2] + ROUT[2]) / 2];
  const pe = phi0 + (span - 2) * deg, tipB = [c[0] + Math.cos(pe) * (RIN[span - 3] + ROUT[span - 3]) / 2, c[1] + Math.sin(pe) * (RIN[span - 3] + ROUT[span - 3]) / 2];
  const postFirst = tipA[1] < tipB[1];
  const spanR = span * deg;
  /** s (0 posterior tip .. 1 anterior tip) -> angle from phi0 along the C */
  const sToPhi = s => (postFirst ? s : 1 - s) * spanR;
  const ch = { c, f, span, spanR, phi0, postFirst, RIN, ROUT };
  ch.rIn = s => rimAt(RIN, sToPhi(s));
  ch.rOut = s => rimAt(ROUT, sToPhi(s));
  ch.dir = s => { const a = phi0 + sToPhi(s); return [Math.cos(a), Math.sin(a)]; };
  /** plane point at (s, ρ) */
  ch.point = (s, rho) => { const d = ch.dir(s), r = ch.rIn(s) + rho * (ch.rOut(s) - ch.rIn(s)); return [c[0] + d[0] * r, c[1] + d[1] * r]; };
  /** s of a plane point (its angle), clamped to 0..1 */
  ch.sOf = q => {
    let a = Math.atan2(q[1] - c[1], q[0] - c[0]) - phi0; a = ((a % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    if (a > spanR) a = a - spanR < 2 * Math.PI - a ? spanR : 0;
    const s = a / spanR; return postFirst ? s : 1 - s;
  };
  return ch;
}

/** Closest point of 2-D point q on polyline L ([[u, v], …] with cumulative length A): { a (length along), g (signed distance,
 *  + on the right of the direction of travel), t (unit tangent) }. lo..hi = segment range to search (default all). */
export function closestOnLine(L, A, q, lo = 0, hi = L.length - 1) {
  let best = { d2: Infinity };
  for (let k = lo; k < hi; k++) {
    const p = L[k], e = [L[k + 1][0] - p[0], L[k + 1][1] - p[1]], ll = e[0] * e[0] + e[1] * e[1];
    let t = ll > 0 ? ((q[0] - p[0]) * e[0] + (q[1] - p[1]) * e[1]) / ll : 0; t = Math.max(0, Math.min(1, t));
    const x = p[0] + e[0] * t - q[0], y = p[1] + e[1] * t - q[1], d2 = x * x + y * y;
    if (d2 < best.d2) best = { d2, k, t, e, ll };
  }
  const { k, t, e, ll } = best, len = Math.sqrt(ll) || 1, tu = [e[0] / len, e[1] / len];
  const g = (q[0] - L[k][0]) * tu[1] - (q[1] - L[k][1]) * tu[0];   // + = right of travel
  return { a: A[k] + t * len, g, t: tu, k };
}

/** Polyline helpers: cumulative length; point and tangent at length a (extrapolated straight past the ends). */
export function lineLen(L) { const A = [0]; for (let k = 1; k < L.length; k++) A.push(A[k - 1] + Math.hypot(L[k][0] - L[k - 1][0], L[k][1] - L[k - 1][1])); return A; }
export function lineAt(L, A, a) {
  let k = 0; while (k < L.length - 2 && A[k + 1] < a) k++;
  const e = [L[k + 1][0] - L[k][0], L[k + 1][1] - L[k][1]], len = A[k + 1] - A[k] || 1, t = (a - A[k]) / len;
  return { p: [L[k][0] + e[0] * t, L[k][1] + e[1] * t], t: [e[0] / len, e[1] / len] };
}

/**
 * Slit cut (see the top of the file). P = Float64Array (mm) vertex positions, T = triangle indices (closed surface).
 * cut = { chart(p3) -> { g, a, b, ok } (g = signed distance to the cut surface, a = along the cut, b = height; ok = g is
 *         meaningful here), slit(a, b) -> bool, surf(a, b) -> p3 (point on the cut surface), gMax (mm, edges farther are not cut),
 *         front(A, B, h) -> [[a, b]…] (optional, step 2B: the crack front's inner points from tip A to tip B; default straight) }
 * h = grid spacing of the torn faces (mm).
 * Returns { P: [[x,y,z]…], T: [[i,j,k]…], info: [{ kind: 'orig'|'chain'|'tip'|'front'|'cap', side: -1|0|1, a, b }…],
 *           chains, fronts, caps: { '1': [vertex ids], '-1': [...] } }.
 */
export function slitCut(P, T, cut, h = 0.25) {
  const nV = P.length / 3, V = [], info = [];
  for (let i = 0; i < nV; i++) { V.push([P[3 * i], P[3 * i + 1], P[3 * i + 2]]); info.push({ kind: 'orig', side: 0 }); }
  const CH = V.map(p => cut.chart(p));
  const g = CH.map(c => (Math.abs(c.g) < 1e-4 ? 1e-4 : c.g));      // nothing exactly on the cut
  const addV = (p, inf) => { V.push(p); info.push(inf); return V.length - 1; };
  const ek = (i, j) => (i < j ? i * 4194304 + j : j * 4194304 + i);
  const X = new Map();
  const crossing = (i, j) => {
    const k = ek(i, j); if (X.has(k)) return X.get(k);
    let c = null;
    if (g[i] * g[j] < 0 && CH[i].ok && CH[j].ok && Math.abs(g[i]) < cut.gMax && Math.abs(g[j]) < cut.gMax) {
      const t = g[i] / (g[i] - g[j]), p = add(V[i], mul(sub(V[j], V[i]), t)), cc = cut.chart(p);
      c = { key: k, i, j, p, a: cc.a, b: cc.b, slit: cut.slit(cc.a, cc.b), ids: null, tip: null, link: [] };
    }
    X.set(k, c); return c;
  };
  const nT = T.length / 3, split = [];
  for (let t = 0; t < nT; t++) {
    const v = [T[3 * t], T[3 * t + 1], T[3 * t + 2]], cs = [crossing(v[0], v[1]), crossing(v[1], v[2]), crossing(v[2], v[0])];
    const got = cs.filter(Boolean);
    if (!got.some(c => c.slit)) continue;
    if (got.length !== 2) throw new Error(`slitCut: triangle ${t} has ${got.length} crossings (cut surface not clean here)`);
    split[t] = cs;
    for (const c of got) {
      if (c.slit && !c.ids) c.ids = { 1: addV(c.p, { kind: 'chain', side: 1, a: c.a, b: c.b }), '-1': addV(c.p, { kind: 'chain', side: -1, a: c.a, b: c.b }) };
      if (!c.slit && c.tip === null) c.tip = addV(c.p, { kind: 'tip', side: 0, a: c.a, b: c.b });
    }
    got[0].link.push(got[1]); got[1].link.push(got[0]);
  }
  const vid = (c, s) => (c.slit ? c.ids[s] : c.tip);
  const sideOf = i => (g[i] > 0 ? 1 : -1);
  const OUT = [];
  for (let t = 0; t < nT; t++) {
    const v = [T[3 * t], T[3 * t + 1], T[3 * t + 2]];
    const cs = split[t];
    if (cs) {
      // lone vertex A (its side differs from the other two), then B, C in the triangle's order
      const s = v.map(sideOf), L = s[0] === s[1] ? 2 : s[0] === s[2] ? 1 : 0;
      const A = v[L], B = v[(L + 1) % 3], C = v[(L + 2) % 3], cAB = cs[L], cCA = cs[(L + 2) % 3];
      const sa = sideOf(A), so = -sa;
      OUT.push([A, vid(cAB, sa), vid(cCA, sa)], [vid(cAB, so), B, C], [vid(cAB, so), C, vid(cCA, so)]);
      continue;
    }
    // a neighbour of a crack tip: split at the tip vertex on its edge (no T-junction)
    let tri = [v];
    for (let e = 0; e < 3; e++) {
      const i = v[e], j = v[(e + 1) % 3], c = X.get(ek(i, j));
      if (!c || c.tip === null) continue;
      const nxt = [];
      for (const q of tri) {
        const m = [0, 1, 2].find(k => (q[k] === i && q[(k + 1) % 3] === j) || (q[k] === j && q[(k + 1) % 3] === i));
        if (m === undefined) { nxt.push(q); continue; }
        const u = q[m], w = q[(m + 1) % 3], o = q[(m + 2) % 3];
        nxt.push([u, c.tip, o], [c.tip, w, o]);
      }
      tri = nxt;
    }
    OUT.push(...tri);
  }
  // chains: slit crossings linked through the split triangles, from crack tip to crack tip
  const tips = [...X.values()].filter(c => c && c.tip !== null && c.link.length);
  if (!tips.length) throw new Error('slitCut: no crack tips (the cut never ends?)');
  const chains = [], seen = new Set();
  for (const t0 of tips) {
    if (seen.has(t0.key)) continue;
    const ch = [t0]; seen.add(t0.key);
    let prev = t0, cur = t0.link[0];
    while (cur) {
      ch.push(cur); seen.add(cur.key);
      if (!cur.slit) break;
      const nx = cur.link.find(c => c !== prev && !seen.has(c.key)) || cur.link.find(c => c !== prev && c.tip !== null && c !== t0);
      prev = cur; cur = nx;
    }
    if (ch[ch.length - 1].slit) throw new Error('slitCut: a chain does not end at a crack tip');
    chains.push(ch);
  }
  // fronts: pair the crack tips by their position along the cut
  const ends = chains.flatMap((ch, ci) => [{ c: ch[0], ci, end: 0 }, { c: ch[ch.length - 1], ci, end: 1 }]).sort((x, y) => x.c.a - y.c.a);
  if (ends.length % 2) throw new Error('slitCut: odd number of crack tips');
  const partner = new Map();
  for (let k = 0; k < ends.length; k += 2) { partner.set(ends[k].c.key, ends[k + 1]); partner.set(ends[k + 1].c.key, ends[k]); }
  // cap polygon: chain, front, chain, front, ... (chart coordinates a, b)
  const poly = [];   // { a, b, id(side) }
  const used = new Set();
  let ci = 0, dir = 1;
  const fronts = [];
  for (let guard = 0; guard < 2 * chains.length + 2; guard++) {
    if (used.has(ci)) break;
    used.add(ci);
    const ch = dir === 1 ? chains[ci] : chains[ci].slice().reverse();
    for (const c of ch) poly.push({ a: c.a, b: c.b, c });
    const last = ch[ch.length - 1], pe = partner.get(last.key);
    // front from `last` to the partner tip (interior points, shared by both lips)
    const A = [last.a, last.b], Bp = [pe.c.a, pe.c.b], L = Math.hypot(Bp[0] - A[0], Bp[1] - A[1]), m = Math.max(1, Math.ceil(L / h));
    const fr = [], inner = cut.front ? cut.front(A, Bp, h) : null;
    if (!inner) for (let k = 1; k < m; k++) {
      const a = A[0] + (Bp[0] - A[0]) * k / m, b = A[1] + (Bp[1] - A[1]) * k / m, id = addV(cut.surf(a, b), { kind: 'front', side: 0, a, b });
      poly.push({ a, b, front: id }); fr.push(id);
    }
    else for (const [a, b] of inner) { const id = addV(cut.surf(a, b), { kind: 'front', side: 0, a, b }); poly.push({ a, b, front: id }); fr.push(id); }
    fronts.push({ from: last.tip, to: pe.c.tip, ids: fr });
    ci = pe.ci; dir = pe.end === 0 ? 1 : -1;
  }
  if (used.size !== chains.length) throw new Error('slitCut: the torn face is not one polygon');
  // interior grid + constrained triangulation of the polygon
  const pts = poly.map(q => [q.a, q.b]), E = pts.map((_, k) => [k, (k + 1) % pts.length]);
  const segD = (q, p0, p1) => { const e = [p1[0] - p0[0], p1[1] - p0[1]], ll = e[0] * e[0] + e[1] * e[1]; let t = ll ? ((q[0] - p0[0]) * e[0] + (q[1] - p0[1]) * e[1]) / ll : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p0[0] + e[0] * t - q[0], p0[1] + e[1] * t - q[1]); };
  // (step 2A's tears count the polygon with the grid points added so far: fewer, coarser torn-face points; kept as it was so
  // their files do not change. Step 2B's cuts set cut.wholeGrid: the polygon alone, a full fine grid.)
  const np = () => (cut.wholeGrid ? nPoly : pts.length);
  const inside = q => { let w = false; const N = np(); for (let k = 0, j = N - 1; k < N; j = k++) { const a = pts[k], b = pts[j]; if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]) w = !w; } return w; };
  const bd = q => { let d = Infinity; const N = np(); for (let k = 0; k < N; k++) d = Math.min(d, segD(q, pts[k], pts[(k + 1) % N])); return d; };
  let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (const p of pts) { lo = [Math.min(lo[0], p[0]), Math.min(lo[1], p[1])]; hi = [Math.max(hi[0], p[0]), Math.max(hi[1], p[1])]; }
  const nPoly = pts.length, grid = [];
  for (let a = lo[0] + h / 2; a < hi[0]; a += h) for (let b = lo[1] + h / 2; b < hi[1]; b += h * 0.866) {
    const q = [a + ((Math.round((b - lo[1]) / (h * 0.866)) % 2) ? h / 2 : 0), b];
    if (inside(q)) { const d = bd(q); if (d > 0.55 * h) { pts.push(q); grid.push(d); } }
  }
  const tris = cdt2d(pts, E, { exterior: false });
  // vertices of each lip's torn face: chain copies / tips, shared front points, own interior points
  const caps = { 1: [], '-1': [] }, capDist = {};
  const ids = { 1: [], '-1': [] };
  for (const s of [1, -1]) {
    for (let k = 0; k < pts.length; k++) {
      let id;
      if (k < nPoly) { const q = poly[k]; id = q.front !== undefined ? q.front : vid(q.c, s); }
      else { id = addV(cut.surf(pts[k][0], pts[k][1]), { kind: 'cap', side: s, a: pts[k][0], b: pts[k][1] }); caps[s].push(id); capDist[id] = grid[k - nPoly]; }
      ids[s].push(id);
    }
  }
  // orientation: lip +1's face must look toward −g (into the cut), lip −1's toward +g
  let vote = 0;
  for (const [i, j, k] of tris) {
    const a = V[ids[1][i]], b = V[ids[1][j]], c = V[ids[1][k]], nn = crs(sub(b, a), sub(c, a)), m = mul(add(add(a, b), c), 1 / 3);
    const l = Math.hypot(...nn); if (!(l > 1e-9)) continue;
    vote += Math.sign(cut.chart(add(m, mul(nn, 0.01 / l))).g - cut.chart(add(m, mul(nn, -0.01 / l))).g);
  }
  const flip1 = vote > 0;   // normal points to +g: wrong for lip +1
  for (const [i, j, k] of tris) {
    // step 2B (a crack front with corners): a torn-face triangle of three front points (shared by both lips) would be the same
    // triangle twice, back to back: left out (the two faces then meet along its third edge)
    if (cut.front && i < nPoly && j < nPoly && k < nPoly && poly[i].front !== undefined && poly[j].front !== undefined && poly[k].front !== undefined) continue;
    const p = [ids[1][i], ids[1][j], ids[1][k]], q = [ids[-1][i], ids[-1][j], ids[-1][k]];
    OUT.push(flip1 ? [p[0], p[2], p[1]] : p, flip1 ? q : [q[0], q[2], q[1]]);
  }
  return { P: V, T: OUT, info, g, chains: chains.map(ch => ch.map(c => ({ a: c.a, b: c.b, p: c.p, ids: c.ids, tip: c.tip }))), fronts, caps, capDist };
}

/** Edge check of a triangle list: { open, nonManifold, inconsistent } (all 0 = closed, consistently oriented). */
export function edgeCheck(T) {
  const und = new Map(), dir = new Set();
  let inconsistent = 0;
  for (const [a, b, c] of T) for (const [u, v] of [[a, b], [b, c], [c, a]]) {
    const k = u < v ? u * 4194304 + v : v * 4194304 + u;
    und.set(k, (und.get(k) || 0) + 1);
    const d = u * 4194304 + v;
    if (dir.has(d)) inconsistent++; else dir.add(d);
  }
  let open = 0, nonManifold = 0;
  for (const n of und.values()) { if (n === 1) open++; else if (n > 2) nonManifold++; }
  return { open, nonManifold, inconsistent };
}

// ---------- fibrous torn faces ----------
/** Deterministic hash noise 0..1. */
export function hash(i, j, k = 0) { let x = Math.imul(i | 0, 374761393) ^ Math.imul(j | 0, 668265263) ^ Math.imul(k | 0, 2147483647); x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; }
export function vnoise(x, y, seed) {   // smooth value noise (step 2B: exported, complex tear)
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(i, j, seed), b = hash(i + 1, j, seed), c = hash(i, j + 1, seed), d = hash(i + 1, j + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/**
 * Fray the torn faces of a slitCut result (in place). dirOf(id) = unit vector out of that lip's torn face (toward the cut).
 * style 'radial' (fibre ends: a brush of short spikes) or 'long' (ridges along the cut, a few loose strands).
 * amp = largest bump (mm). Points near the face border are kept still (no cracks), so the face stays closed.
 */
export function fray(R, dirOf, style, amp, seed = 1) {
  const taper = d => { const t = Math.min(1, d / 0.9); return t * t * (3 - 2 * t); };
  for (const s of [1, -1]) {
    for (const id of R.caps[s]) {
      const inf = R.info[id], a = inf.a, b = inf.b;
      let k;
      if (style === 'radial') {   // fibre bundles cut across: blocky spikes ~0.35 mm, mostly short, some long
        const cell = hash(Math.floor(a / 0.32), Math.floor(b / 0.32), seed * 7 + (s > 0 ? 1 : 2));
        k = 0.25 * vnoise(a / 0.6, b / 0.6, seed + (s > 0 ? 11 : 13)) + 0.75 * Math.pow(cell, 2.2) - 0.15;
      } else {                    // fibres along the cut: ridges in height, waving slowly along the tear
        const r = vnoise(a / 3.5, b / 0.28 + 0.6 * Math.sin(a / 2.3), seed + (s > 0 ? 21 : 23));
        k = 0.8 * r + 0.2 * hash(Math.floor(a / 1.1), Math.floor(b / 0.25), seed + 5) - 0.3;
      }
      R.P[id] = add(R.P[id], mul(dirOf(id), amp * k * taper(R.capDist[id])));
    }
  }
}
