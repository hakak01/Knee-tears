// knee-tears step 2B (dev tool, used by tears.mjs): the rest of SPEC "Tears" A — flap, horizontal cleavage, complex /
// degenerative. Each on the medial or lateral meniscus, at the anterior horn, body or posterior horn. Millimetres here, knee
// frame (+x medial, +y up the tibia, +z front). Pure functions (tears.mjs reads the knee, writes the files). Prints nothing.
//  - FLAP (oblique "parrot-beak" flap): a straight vertical cut from the free edge obliquely into the body; the tongue between
//    the cut and the free edge is attached at its base (a radial hinge line). It turns about the bottom of its hinge: 0 = in its
//    bed, 1 = flipped 180° DOWN, under the meniscus next to it (hidden; it starts there). The first 1.2 mm next to the hinge
//    bends gradually (a rounded knuckle stays at the base of the empty bed).
//  - HORIZONTAL CLEAVAGE: a horizontal split at mid-height from the free edge 65 % of the way to the rim (≤ 9 mm), 20 mm long:
//    an upper and a lower leaf. The upper leaf bends up about the deep end of the split (its crack front), up to 25°; it is
//    attached at both ends of the split and along the front (the bend fades in over 2.5 mm from the front, 5 mm from each end).
//    Its map: a = along the free edge, b = out from it along the rays from the meniscus's chart centre (rays never cross).
//  - COMPLEX / DEGENERATIVE: over 26 mm of the free edge, the edge is worn back (eroded, up to 1.4 mm, irregular) and
//    fibrillated (shaggy surface near the edge), with 4 small radial / oblique clefts (2–4 mm deep), each opening like a small
//    radial tear (two lips).
// Per vertex (TEXCOORD_0 of the tear file, read by js/tear.js): (w, a / 100). Flap: w = how much of the flip this vertex
// takes (0 at the hinge .. 1), a = distance from the hinge (mm). Horizontal: w = how much of the lift (taper), a = along the
// crack front (mm). Complex: w = signed lip weight (+ / − lip of its cleft, as a radial tear), a = the cleft's number.
import { closestOnLine, lineLen, lineAt, slitCut, fray, hash, vnoise, V3 } from './tearcut.mjs';

const { sub, add, mul, dot, crs, nrm } = V3;
export const FLAP = { lenMM: 7, depthMM: 4, maxRho: 0.55, blendMM: 1.2, flipDeg: 180, amp: 0.3, tiltMaxDeg: 40, hideMM: 0.6 };
export const HORIZ = { lenMM: 20, rho: 0.65, maxDepthMM: 9, endMM: 5, rampMM: 2.5, liftDeg: 25, level: 0.5, capMM: 0.4, amp: 0.15 };
export const COMPLEX = {
  clefts: [{ at: -8.6, depth: 3.6, deg: -18 }, { at: -3.1, depth: 4.2, deg: 8 }, { at: 2.4, depth: 3.2, deg: -6 }, { at: 7.9, depth: 3.9, deg: 20 }],
  maxRho: 0.55, lambdaMM: 1.1, gapMM: 1.1, baseOpen: 0.1, spanMM: 26, erodeMM: 1.4, fallMM: 3.2, fibMM: 0.18, amp: 0.3,
};

// ---------- small helpers ----------
const r2 = x => Math.round(x * 100) / 100;
const r4 = x => Math.round(x * 1e4) / 1e4;
const v4 = p => p.map(r4);
const sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]], add2 = (a, b) => [a[0] + b[0], a[1] + b[1]], mul2 = (a, k) => [a[0] * k, a[1] * k];
const dot2 = (a, b) => a[0] * b[0] + a[1] * b[1], n2 = a => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };
const clamp01 = x => Math.max(0, Math.min(1, x));
const sstep = x => { const t = clamp01(x); return t * t * (3 - 2 * t); };
function rotAxis(k, th) { const c = Math.cos(th), s = Math.sin(th), t = 1 - c, [x, y, z] = k;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]; }
const mv = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
const flat = R => ({ P: Float64Array.from(R.P.flat()), T: Uint32Array.from(R.T.flat()) });

/** A C line at fraction rho of the width: points every 0.0025 of s, with their s and cumulative length. */
function cLine(ch, rho) { const L = [], S = []; for (let i = 0; i <= 400; i++) { const s = i / 400; L.push(ch.point(s, rho)); S.push(s); } return { L, S, A: lineLen(L) }; }
const arcOf = (cl, s) => { const x = Math.max(0, Math.min(399.999, s * 400)), i = Math.floor(x), t = x - i; return cl.A[i] + (cl.A[i + 1] - cl.A[i]) * t; };
const sOfArc = (cl, a) => { let k = 0; while (k < cl.A.length - 2 && cl.A[k + 1] < a) k++; const t = clamp01((a - cl.A[k]) / (cl.A[k + 1] - cl.A[k] || 1)); return cl.S[k] + (cl.S[k + 1] - cl.S[k]) * t; };
/** Unit in-plane direction across the C at s, pointing out to the rim. */
function outward(ch, s) { const p = ch.point(s, 0), q = ch.point(s, 1); return n2(sub2(q, p)); }

/** Ragged edge (as tears.mjs): each lip's cut-edge points pulled back a little into their own lip (a thin irregular line). */
function ragged(R, capDir, k0, seed) {
  const nb = new Map();
  for (const t of R.T) for (let k = 0; k < 3; k++) { const i = t[k]; if (!nb.has(i)) nb.set(i, []); nb.get(i).push(t[(k + 1) % 3], t[(k + 2) % 3]); }
  R.info.forEach((inf, id) => {
    if (inf.kind !== 'chain') return;
    let near = Infinity; for (const j of nb.get(id) || []) if (j !== id) near = Math.min(near, Math.hypot(...sub(R.P[j], R.P[id])));
    const k = k0 * hash(Math.round(inf.a * 7), Math.round(inf.b * 7), 99 + seed);
    R.P[id] = add(R.P[id], mul(capDir(id), -Math.min(k, 0.35 * near)));
  });
}

/** A straight vertical cut through plane point O along unit t (2-D); slit for a in (from, to). */
function lineCut(f, O, t, from, to, reach = 12) {
  const N = [t[1], -t[0]];
  const loc = q => { const d = sub2(q, O); return { a: dot2(d, t), g: dot2(d, N) }; };
  return {
    kind: 'line', O, t, N, loc, wholeGrid: true,
    chart: p => { const l = loc(f.to2(p)); return { g: l.g, a: l.a, b: f.h(p), ok: l.a > from - 1 && l.a < to + reach && Math.abs(l.g) < 6 }; },
    slit: a => a > from && a < to,
    surf: (a, b) => f.to3(O[0] + t[0] * a, O[1] + t[1] * a, b),
    gMax: 3,
  };
}

/** A vertical cut along a 2-D polyline L (plane points); slit for a (length along L) in (from, to). Straight 6 mm past each end. */
function polyCut(f, L0, from, to) {
  const A0 = lineLen(L0), e0 = lineAt(L0, A0, 0).t, e1 = lineAt(L0, A0, A0[A0.length - 1]).t, S0 = L0[0], S1 = L0[L0.length - 1];
  const line = [[S0[0] - e0[0] * 6, S0[1] - e0[1] * 6], ...L0, [S1[0] + e1[0] * 6, S1[1] + e1[1] * 6]], A = lineLen(line);
  const loc = q => { const c = closestOnLine(line, A, q); return { a: c.a - 6, g: c.g, t: c.t }; };   // a = 0 at L0's first point
  return {
    kind: 'poly', line, A, loc, wholeGrid: true,
    chart: p => { const c = closestOnLine(line, A, f.to2(p)); return { g: c.g, a: c.a - 6, b: f.h(p), ok: c.a > A[1] - 1 && c.a < A[A.length - 2] + 4 && Math.abs(c.g) < 6 }; },
    slit: a => a > from && a < to,
    surf: (a, b) => { const q = lineAt(line, A, a + 6).p; return f.to3(q[0], q[1], b); },
    gMax: 3,
  };
}

/** Signed in-plane distance to a simple polygon (2-D points): < 0 inside. */
export function polyDist(poly, q) {
  let d = Infinity, inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j], e = sub2(b, a), ll = dot2(e, e), t = ll ? clamp01(dot2(sub2(q, a), e) / ll) : 0;
    d = Math.min(d, Math.hypot(a[0] + e[0] * t - q[0], a[1] + e[1] * t - q[1]));
    if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside ? -d : d;
}

const counts = (R, m, W) => ({ verts: R.P.length, tris: R.T.length, origTris: m.idx.length / 3, capVerts: R.caps[1].length + R.caps[-1].length,
  movingVerts: W.reduce((s, w) => s + (w !== 0), 0) });

// =====================================================================================================================
// FLAP
// =====================================================================================================================
export function makeFlap({ P, m, f, ch, s0, lk, seed, sdf }) {
  const cl = cLine(ch, 0), dirS = lk === 'ant' ? 1 : -1;          // the tongue points away from the body's middle; hinge toward it
  const aC = arcOf(cl, s0), sB = sOfArc(cl, aC - dirS * FLAP.lenMM / 2), sA = sOfArc(cl, aC + dirS * FLAP.lenMM / 2);
  const width = ch.rOut(sB) - ch.rIn(sB), rhoH = Math.min(FLAP.maxRho, FLAP.depthMM / width), depth = rhoH * width;
  const D2 = ch.point(sB, 0), B2 = ch.point(sB, rhoH), Arim = ch.point(sA, 0);
  const e2 = n2(sub2(B2, D2));
  let d2 = [e2[1], -e2[0]]; if (dot2(sub2(Arim, D2), d2) < 0) d2 = [-d2[0], -d2[1]];
  const Dp = add2(D2, mul2(e2, -4));
  // the cut: straight in the meniscus's own (s, ρ) map from the free edge at sA to the hinge's deep end (so it meets the free
  // edge at the same slant wherever the C curves), and 2 mm on, straight, into the notch
  const Lc = []; for (let i = 0; i <= 32; i++) { const t = i / 32; Lc.push(ch.point(sA + (sB - sA) * t, rhoH * t)); }
  const tA = n2(sub2(Lc[1], Lc[0])); Lc.unshift(add2(Lc[0], mul2(tA, -2)));
  const cut0 = polyCut(f, Lc, 0, 1), len = cut0.loc(B2).a;
  let entry = Infinity;   // where the cut enters the meniscus
  for (let i = 0; i < P.length; i += 3) { const c = cut0.loc(f.to2([P[i], P[i + 1], P[i + 2]])); if (Math.abs(c.g) < 0.5 && c.a > 0 && c.a < len) entry = Math.min(entry, c.a); }
  const cut = polyCut(f, Lc, entry - 1.2, len), Acut = lineAt(cut.line, cut.A, entry - 1.5 + 6).p;
  const poly = [Dp, Acut, ...Lc.filter((q, i) => i > 0 && cut.loc(q).a > entry - 1.5 && i % 2 === 0), B2];
  const cen = mul2(add2(add2(D2, Arim), B2), 1 / 3), flapSide = Math.sign(cut.loc(cen).g);
  const R = slitCut(P, m.idx, cut, 0.2);
  const capDir = id => { const c = cut.loc(f.to2(R.P[id])); return mul(nrm(f.dir3(c.t[1], -c.t[0])), -R.info[id].side); };   // + g = right of the cut's travel
  fray(R, capDir, 'radial', FLAP.amp, seed);
  ragged(R, capDir, 0.14, seed);
  // the hinge axis: along the bottom of the meniscus under the hinge line (fitted), turning the tongue DOWN
  const bins = new Map();
  for (let i = 0; i < P.length; i += 3) {
    const p = [P[i], P[i + 1], P[i + 2]], q = sub2(f.to2(p), D2), u = dot2(q, d2), v = dot2(q, e2);
    if (Math.abs(u) > 0.5 || v < -0.5 || v > depth + 0.5) continue;
    const k = Math.round(v / 0.5), h = f.h(p); bins.set(k, Math.min(bins.has(k) ? bins.get(k) : Infinity, h));
  }
  let sx = 0, sy = 0, sxx = 0, sxy = 0, nb = 0;
  for (const [k, h] of bins) { const v = k * 0.5; sx += v; sy += h; sxx += v * v; sxy += v * h; nb++; }
  const h1 = nb > 2 ? (nb * sxy - sx * sy) / (nb * sxx - sx * sx) : 0, h0 = nb ? (sy - h1 * sx) / nb : 0;
  const H0 = f.to3(D2[0], D2[1], h0), H1 = f.to3(D2[0] + e2[0] * depth, D2[1] + e2[1] * depth, h0 + h1 * depth), d3 = nrm(f.dir3(...d2));
  let k3 = nrm(sub(H1, H0)); if (dot(crs(k3, d3), f.n) > 0) k3 = mul(k3, -1);        // k × d points down: the tongue turns under
  // per vertex: is it the flap (the cutter's own side; points on the cut lie on the outline)?
  const n = R.P.length, isFlap = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const inf = R.info[i];
    isFlap[i] = inf.kind === 'orig' ? polyDist(poly, f.to2(R.P[i])) < 0.2 && Math.sign(R.g[i]) === flapSide : (inf.kind === 'chain' || inf.kind === 'cap') && inf.side === flapSide;
  }
  // the fold line: through H0, leaning toward the flap at its outer end by `tilt` (turned about the plateau normal). Turned 180°
  // about the hinge line itself, the tongue's image can stick out past the free edge where the C opens; leaning the line by β
  // swings the image 2β out toward the rim, under the meniscus. Smallest β (2.5° steps) that hides ≥ 95 % (else the best).
  const out3 = nrm(f.dir3(...e2)), lean = nrm(crs(out3, d3));
  const hidden = (k, e) => {
    const Rk = rotAxis(k, Math.PI); let inC = 0, all = 0;
    for (let i = 0; i < n; i += 3) {
      if (!isFlap[i] || dot(sub(R.P[i], H0), e) <= FLAP.blendMM) continue;
      const q2 = f.to2(add(H0, mv(Rk, sub(R.P[i], H0)))), sq = ch.sOf(q2), r = Math.hypot(q2[0] - ch.c[0], q2[1] - ch.c[1]);
      all++; if (sq > 0.01 && sq < 0.99 && r > ch.rIn(sq) + FLAP.hideMM && r < ch.rOut(sq) - FLAP.hideMM) inC++;
    }
    return all ? inC / all : 0;
  };
  let tilt = 0, best = -1;
  for (let deg = 0; deg <= FLAP.tiltMaxDeg + 1e-9; deg += 2.5) {
    const Rb = rotAxis(lean, deg * Math.PI / 180), h = hidden(mv(Rb, k3), mv(Rb, d3));
    if (h > best + 0.01) { best = h; tilt = deg; }
    if (h >= 0.95) break;
  }
  const Rt = rotAxis(lean, tilt * Math.PI / 180);
  k3 = nrm(mv(Rt, k3)); const e1 = nrm(mv(Rt, d3));
  // per vertex: w (share of the flip) and u (distance from the fold line, mm)
  const W = new Float32Array(n), AA = new Float32Array(n);
  let reach = 0, nFlap = 0;
  for (let i = 0; i < n; i++) {
    const p = R.P[i], u = dot(sub(p, H0), e1);
    AA[i] = u;
    if (!isFlap[i] || u <= 0) continue;
    W[i] = clamp01(u / FLAP.blendMM); if (W[i] < 0.002) W[i] = 0;
    if (W[i]) { nFlap++; reach = Math.max(reach, Math.hypot(...sub(p, H0))); }
  }
  // where the hidden flap lies: its distance to the tibia (+ cartilage) field (info)
  const T = sdf.fields.tibia, Rh = rotAxis(k3, Math.PI);
  let tMin = Infinity, tMax = -Infinity;
  for (let i = 0; i < n; i += 5) if (W[i] === 1) { const q = add(H0, mv(Rh, sub(R.P[i], H0))), d = T.dist(...q.map(x => x / 1000)) * 1000; tMin = Math.min(tMin, d); tMax = Math.max(tMax, d); }
  const json = {
    bend: { kind: 'flap', H: v4(H0), k: v4(k3), e1: v4(e1), tiltDeg: tilt, hiddenShare: r2(best), maxDeg: FLAP.flipDeg, blendMM: FLAP.blendMM, poly: poly.map(v4), reachMM: r2(reach + 1),
      lenMM: r2(Math.hypot(...sub2(Arim, D2))), depthMM: r2(depth), hiddenTibiaMM: [r2(tMin), r2(tMax)] },
    dofs: ['flip'],
  };
  return { json, R, W, AA, counts: counts(R, m, W) };
}

// =====================================================================================================================
// HORIZONTAL CLEAVAGE
// =====================================================================================================================
export function makeHoriz({ P, m, f, ch, s0, seed, sdf }) {
  // map of the sheet: a = length along the FREE EDGE, b = distance from it out toward the rim (+), along the rays from the
  // meniscus's chart centre (rays never cross: the map stays clean where the free edge curves). depth(a) = where the split ends.
  const cl = cLine(ch, 0), cen = ch.c;
  const dep = s => Math.min(HORIZ.rho, HORIZ.maxDepthMM / (ch.rOut(s) - ch.rIn(s))) * (ch.rOut(s) - ch.rIn(s));
  const loc = q => { const s = ch.sOf(q); return { s, a: arcOf(cl, s), b: Math.hypot(q[0] - cen[0], q[1] - cen[1]) - ch.rIn(s) }; };
  const at2 = (a, b) => { const s = sOfArc(cl, a), d = ch.dir(s), r = ch.rIn(s) + b; return [cen[0] + d[0] * r, cen[1] + d[1] * r]; };
  const aEnd = cl.A[cl.A.length - 1], DA = [];
  for (let a = 0; a <= aEnd + 1e-9; a += 0.5) DA.push(dep(sOfArc(cl, a)));
  let DL = DA;
  for (let pass = 0; pass < 4; pass++) DL = DL.map((_, k) => { let sm = 0, w = 0; for (let j = Math.max(0, k - 6); j <= Math.min(DL.length - 1, k + 6); j++) { sm += DL[j]; w++; } return sm / w; });   // smooth (no kinks in the deep end)
  const depth = a => { const x = Math.max(0, Math.min(DL.length - 1.0001, a / 0.5)), i = Math.floor(x), t = x - i; return DL[i] + (DL[i + 1] - DL[i]) * t; };
  const aC = arcOf(cl, s0), a0 = aC - HORIZ.lenMM / 2, a1 = aC + HORIZ.lenMM / 2;
  // height map of the meniscus over (a, b): top and bottom, the split at `level` between them (smoothed)
  const G = 0.25, aLo = a0 - 6, aHi = a1 + 6, bLo = -4, bHi = HORIZ.maxDepthMM + 4;   // not as far as the C's other arm
  const NA = Math.round((aHi - aLo) / G) + 1, NB = Math.round((bHi - bLo) / G) + 1;
  const top = new Float64Array(NA * NB).fill(-Infinity), bot = new Float64Array(NA * NB).fill(Infinity);
  const nv = P.length / 3, VA = new Float64Array(nv), VB = new Float64Array(nv), VH = new Float64Array(nv);
  for (let i = 0; i < nv; i++) { const p = [P[3 * i], P[3 * i + 1], P[3 * i + 2]], c = loc(f.to2(p)); VA[i] = c.s > 0.003 && c.s < 0.997 ? c.a : -1e9; VB[i] = c.b; VH[i] = f.h(p); }
  const idx = m.idx;
  for (let t = 0; t < idx.length; t += 3) {
    const v = [idx[t], idx[t + 1], idx[t + 2]];
    if (v.some(i => VA[i] < aLo - 1 || VA[i] > aHi + 1 || VB[i] < bLo - 1 || VB[i] > bHi + 1)) continue;
    const xa = v.map(i => VA[i]), xb = v.map(i => VB[i]);
    const den = (xb[1] - xb[2]) * (xa[0] - xa[2]) + (xa[2] - xa[1]) * (xb[0] - xb[2]); if (Math.abs(den) < 1e-12) continue;
    const ia0 = Math.max(0, Math.ceil((Math.min(...xa) - aLo) / G)), ia1 = Math.min(NA - 1, Math.floor((Math.max(...xa) - aLo) / G));
    const ib0 = Math.max(0, Math.ceil((Math.min(...xb) - bLo) / G)), ib1 = Math.min(NB - 1, Math.floor((Math.max(...xb) - bLo) / G));
    for (let ia = ia0; ia <= ia1; ia++) for (let ib = ib0; ib <= ib1; ib++) {
      const a = aLo + ia * G, b = bLo + ib * G;
      const l0 = ((xb[1] - xb[2]) * (a - xa[2]) + (xa[2] - xa[1]) * (b - xb[2])) / den, l1 = ((xb[2] - xb[0]) * (a - xa[2]) + (xa[0] - xa[2]) * (b - xb[2])) / den, l2 = 1 - l0 - l1;
      if (l0 < -1e-9 || l1 < -1e-9 || l2 < -1e-9) continue;
      const h = l0 * VH[v[0]] + l1 * VH[v[1]] + l2 * VH[v[2]], k = ia * NB + ib;
      if (h > top[k]) top[k] = h; if (h < bot[k]) bot[k] = h;
    }
  }
  let mid = new Float64Array(NA * NB).fill(NaN);
  for (let k = 0; k < mid.length; k++) if (top[k] > bot[k] - 1e-9 && Number.isFinite(top[k])) mid[k] = bot[k] + HORIZ.level * (top[k] - bot[k]);
  for (let ia = 0; ia < NA; ia++) {           // fill along b: inside the notch / past the rim = the nearest covered value
    const col = k => ia * NB + k; let first = -1, last = -1;
    for (let ib = 0; ib < NB; ib++) if (!Number.isNaN(mid[col(ib)])) { if (first < 0) first = ib; last = ib; }
    if (first < 0) continue;
    for (let ib = 0; ib < first; ib++) mid[col(ib)] = mid[col(first)];
    for (let ib = last + 1; ib < NB; ib++) mid[col(ib)] = mid[col(last)];
    for (let ib = first; ib <= last; ib++) if (Number.isNaN(mid[col(ib)])) { let j = ib; while (Number.isNaN(mid[col(j)])) j++; mid[col(ib)] = mid[col(j)]; }
  }
  for (let ia = 0; ia < NA; ia++) if (Number.isNaN(mid[ia * NB])) {   // whole columns empty: the nearest filled column
    let j = 1; while (j < NA && Number.isNaN(mid[Math.min(NA - 1, ia + j) * NB]) && Number.isNaN(mid[Math.max(0, ia - j) * NB])) j++;
    const src = !Number.isNaN(mid[Math.min(NA - 1, ia + j) * NB]) ? Math.min(NA - 1, ia + j) : Math.max(0, ia - j);
    for (let ib = 0; ib < NB; ib++) mid[ia * NB + ib] = mid[src * NB + ib];
  }
  for (let pass = 0; pass < 3; pass++) {      // smooth (3 × 3 box, 3 passes)
    const o = new Float64Array(mid.length);
    for (let ia = 0; ia < NA; ia++) for (let ib = 0; ib < NB; ib++) {
      let s = 0, w = 0;
      for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) { const x = ia + da, y = ib + db; if (x < 0 || y < 0 || x >= NA || y >= NB) continue; s += mid[x * NB + y]; w++; }
      o[ia * NB + ib] = s / w;
    }
    mid = o;
  }
  const Hs = (a, b) => {
    const x = Math.max(0, Math.min(NA - 1.0001, (a - aLo) / G)), y = Math.max(0, Math.min(NB - 1.0001, (b - bLo) / G)), i = Math.floor(x), j = Math.floor(y), tx = x - i, ty = y - j;
    const q = (ii, jj) => mid[ii * NB + jj];
    return (q(i, j) * (1 - tx) + q(i + 1, j) * tx) * (1 - ty) + (q(i, j + 1) * (1 - tx) + q(i + 1, j + 1) * tx) * ty;
  };
  const cut = {
    kind: 'sheet', wholeGrid: true,
    chart: p => { const c = loc(f.to2(p)); return { g: f.h(p) - Hs(c.a, c.b), a: c.a, b: c.b, ok: c.s > 0.003 && c.s < 0.997 && c.a > aLo && c.a < aHi && c.b > bLo && c.b < bHi }; },
    slit: (a, b) => a > a0 && a < a1 && b < depth(a),
    surf: (a, b) => { const q = at2(a, b); return f.to3(q[0], q[1], Hs(a, b)); },
    // crack front: from one tip (on the free edge) out to the split's deep end, along it, back in to the other tip
    front: (P0, P1, h) => {
      const pts = [], d0 = depth(P0[0]), d1 = depth(P1[0]);
      for (let n = Math.max(1, Math.ceil((d0 - P0[1]) / h)), j = 1; j <= n; j++) pts.push([P0[0], P0[1] + (d0 - P0[1]) * j / n]);
      for (let n = Math.max(1, Math.ceil(Math.abs(P1[0] - P0[0]) / h)), j = 1; j < n; j++) { const a = P0[0] + (P1[0] - P0[0]) * j / n; pts.push([a, depth(a)]); }
      for (let n = Math.max(1, Math.ceil((d1 - P1[1]) / h)), j = 0; j < n; j++) pts.push([P1[0], d1 + (P1[1] - d1) * j / n]);
      return pts;
    },
    gMax: 3,
  };
  const R = slitCut(P, m.idx, cut, HORIZ.capMM);
  const capDir = id => mul(f.n, -R.info[id].side);                   // upper leaf's torn face looks down, lower leaf's up
  fray(R, capDir, 'long', HORIZ.amp, seed);
  ragged(R, capDir, 0.08, seed);
  // per vertex: the upper leaf (above the split, short of its deep end, between the ends) bends up; w = taper(a) · ramp
  const E = HORIZ.endMM, taper = a => sstep((a - a0) / E) * sstep((a1 - a) / E), ramp = (a, b) => sstep((depth(a) - b) / HORIZ.rampMM);
  const n = R.P.length, W = new Float32Array(n), AA = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const inf = R.info[i], c = cut.chart(R.P[i]);
    AA[i] = c.a;
    const upper = inf.kind === 'orig' ? c.ok && R.g[i] > 0 && c.b < depth(c.a) && c.a > a0 && c.a < a1 : (inf.kind === 'chain' || inf.kind === 'cap') && inf.side === 1;
    if (!upper) continue;
    W[i] = taper(c.a) * ramp(c.a, c.b); if (W[i] < 0.002) W[i] = 0;
  }
  // the bend axes along the split's deep end (every 1 mm of a): point (deep end, split height), direction (along the deep
  // end, so that turning by + lifts the leaf: inward × up)
  const axis = a => {
    const F = at2(a, depth(a)), Fp = at2(a + 1.5, depth(a + 1.5)), Fm = at2(a - 1.5, depth(a - 1.5)), tt = n2(sub2(Fp, Fm));
    let inw = [tt[1], -tt[0]]; const toEdge = sub2(at2(a, 0), F); if (dot2(inw, toEdge) < 0) inw = [-inw[0], -inw[1]];
    const e1 = nrm(f.dir3(...inw)), H = f.to3(F[0], F[1], Hs(a, depth(a)));
    return { H, k: nrm(crs(e1, f.n)), e1 };
  };
  const axes = [];
  for (let a = a0; a <= a1 + 1e-9; a += 1) { const x = axis(a); axes.push({ a: r2(a), H: v4(x.H), k: v4(x.k), e1: v4(x.e1), depth: r2(depth(a)) }); }
  // the split's height over (a, b) for the app (0.5 mm grid, a0 − 1 .. a1 + 1, b = −2 .. deepest + 1)
  let dMax = 0; for (let a = a0; a <= a1; a += 0.5) dMax = Math.max(dMax, depth(a));
  const sg = { a0: r2(a0 - 1), b0: -2, step: 0.5 };
  sg.na = Math.ceil((a1 + 1 - sg.a0) / 0.5) + 1; sg.nb = Math.ceil((dMax + 1 - sg.b0) / 0.5) + 1; sg.h = [];
  for (let ia = 0; ia < sg.na; ia++) for (let ib = 0; ib < sg.nb; ib++) sg.h.push(r2(Hs(sg.a0 + ia * 0.5, sg.b0 + ib * 0.5)));
  // the map for the app: s from the angle around the chart centre (s is linear in it), then a and the free edge's radius by s
  const sLo = Math.max(0, sOfArc(cl, a0 - 12)), sHi = Math.min(1, sOfArc(cl, a1 + 12)), polar = { c: v4(cen), phi0: r4(ch.phi0 * 180 / Math.PI), spanDeg: ch.span, postFirst: ch.postFirst,
    s0: r4(sLo), ds: 0.002, a: [], rin: [] };
  for (let sv = sLo; sv <= sHi + 1e-9; sv += 0.002) { polar.a.push(r2(arcOf(cl, sv))); polar.rin.push(r2(ch.rIn(sv))); }
  // leaf at full lift vs the femur (MRI pose, info) and how high its free edge rises
  const Fm = sdf.fields.femur; let fMin = Infinity, rise = 0;
  for (let i = 0; i < n; i += 3) if (W[i] > 0.5) {
    const x = axis(cut.chart(R.P[i]).a), q = add(x.H, mv(rotAxis(x.k, W[i] * HORIZ.liftDeg * Math.PI / 180), sub(R.P[i], x.H)));
    fMin = Math.min(fMin, Fm.dist(...q.map(v => v / 1000)) * 1000); rise = Math.max(rise, dot(sub(q, R.P[i]), f.n));
  }
  const json = {
    bend: { kind: 'horiz', maxDeg: HORIZ.liftDeg, a0: r2(a0), a1: r2(a1), rampMM: HORIZ.rampMM, endMM: E, axes, sheet: sg, polar,
      depthMM: r2(dMax), femurMM: r2(fMin), riseMM: r2(rise) },
    dofs: ['lift'],
  };
  return { json, R, W, AA, counts: counts(R, m, W) };
}

// =====================================================================================================================
// COMPLEX / DEGENERATIVE
// =====================================================================================================================
export function makeComplex({ P, m, f, ch, s0, seed }) {
  const cl = cLine(ch, 0), aC = arcOf(cl, s0), C = COMPLEX;
  let Pk = P, Tk = m.idx, info = null, R = null, P0 = null;
  const clefts = [];
  C.clefts.forEach((c, k) => {
    const s = sOfArc(cl, aC + c.at), Rm = ch.point(s, 0), N0 = outward(ch, s), th = c.deg * Math.PI / 180;
    const N = n2([N0[0] * Math.cos(th) - N0[1] * Math.sin(th), N0[0] * Math.sin(th) + N0[1] * Math.cos(th)]);
    let T2 = [-N[1], N[0]]; const ahead = sub2(ch.point(Math.min(1, s + 0.01), 0), ch.point(Math.max(0, s - 0.01), 0));
    if (dot2(T2, ahead) < 0) T2 = [-T2[0], -T2[1]];                   // + = toward the anterior horn (as the radial tear)
    // where the cut line enters the meniscus (free edge), from the points near the line
    let aIn = Infinity;
    for (let i = 0; i < Pk.length; i += 3) { const q = sub2(f.to2([Pk[i], Pk[i + 1], Pk[i + 2]]), Rm), a = dot2(q, N), g = dot2(q, T2); if (Math.abs(g) < 0.5 && Math.abs(a) < 6) aIn = Math.min(aIn, a); }
    const width = ch.rOut(s) - ch.rIn(s), a1 = aIn + Math.min(c.depth, C.maxRho * width);
    // the cut, with its own frame: a along N, g along T2 (the line cut's normal [t1, −t0] = −T2 for t = N: flip to keep g along T2)
    const cut = lineCut(f, Rm, N, aIn - 3, a1, 8), loc0 = cut.loc;
    cut.loc = q => { const l = loc0(q); return { a: l.a, g: dot2(sub2(q, Rm), T2) }; };
    cut.chart = p => { const l = cut.loc(f.to2(p)); return { g: l.g, a: l.a, b: f.h(p), ok: l.a > aIn - 4 && l.a < a1 + 8 && Math.abs(l.g) < 6 }; };
    const n0 = Pk.length / 3;
    R = slitCut(Pk, Tk, cut, 0.2);
    const T3 = nrm(f.dir3(...T2)), capDir = id => mul(T3, -R.info[id].side);
    fray(R, capDir, 'radial', C.amp, seed * 10 + k);
    ragged(R, capDir, 0.14, seed * 10 + k);
    const inf2 = R.info.map((x, i) => (i < n0 && info ? info[i] : { ...x, k: x.kind === 'orig' ? -1 : k }));
    info = inf2;
    clefts.push({ k, s, M0: Rm, N, T2, aIn, a1 });
    ({ P: Pk, T: Tk } = flat(R));
  });
  P0 = R.P.map(p => p.slice());                                       // after the cuts (before the wear): the lip weights
  const n = R.P.length, W = new Float32Array(n), AA = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const q = f.to2(P0[i]), inf = info[i];
    let best = 0, bk = 0;
    clefts.forEach((c, k) => {
      const d = sub2(q, c.M0), a = dot2(d, c.N), g = dot2(d, c.T2);
      if (a < c.aIn - 2) return;
      const side = inf.k === k && (inf.kind === 'chain' || inf.kind === 'cap') ? inf.side : (g > -1e-4 ? 1 : -1);   // as the cutter (it nudges points on the cut to +)
      const ww = clamp01((c.a1 - a) / (c.a1 - c.aIn)) * Math.exp(-(inf.k === k && inf.kind !== 'orig' ? 0 : Math.abs(g)) / C.lambdaMM);
      if (ww > Math.abs(best) && inf.kind !== 'front' && inf.kind !== 'tip') { best = side * ww; bk = k; }
    });
    W[i] = Math.abs(best) < 0.002 ? 0 : best; AA[i] = bk;
  }
  // wear of the free edge: points pushed out toward the rim (radially from the chart centre), most at the edge, fading over
  // fallMM; how much = an irregular profile along the edge (table per degree, also used by the app), × a little height noise
  const deg = Math.PI / 180, cen = ch.c, E0 = new Float64Array(360), RIN = new Float64Array(360);
  for (let b = 0; b < 360; b++) {
    const q = [cen[0] + Math.cos(b * deg) * 20, cen[1] + Math.sin(b * deg) * 20], s = ch.sOf(q), arc = arcOf(cl, s) - aC;
    RIN[b] = ch.rIn(s);
    const inC = Math.abs(((Math.atan2(q[1] - cen[1], q[0] - cen[0]) - ch.phi0) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI)) <= ch.spanR;
    const prof = clamp01(0.15 + 0.85 * (0.6 * vnoise(arc / 2.4 + 5, 0.5, seed + 31) + 0.4 * vnoise(arc / 0.9 + 9, 7.3, seed + 37)));
    E0[b] = inC ? C.erodeMM * prof * sstep((C.spanMM / 2 - Math.abs(arc)) / 4) : 0;
  }
  const atDeg = (arr, q) => { let x = Math.atan2(q[1] - cen[1], q[0] - cen[0]) / deg; x = ((x % 360) + 360) % 360; const i = Math.floor(x), t = x - i; return arr[i] * (1 - t) + arr[(i + 1) % 360] * t; };
  const fall = r => (r <= 0 ? 1 : r >= C.fallMM ? 0 : (1 - r / C.fallMM) ** 2);
  for (let i = 0; i < n; i++) {
    const p = R.P[i], q = f.to2(p), e = atDeg(E0, q); if (!(e > 0)) continue;
    const rr = Math.hypot(q[0] - cen[0], q[1] - cen[1]), amt = e * fall(rr - atDeg(RIN, q)) * (1 + 0.5 * (vnoise((0.8 * q[0] + 0.6 * q[1]) / 0.7, f.h(p) / 0.5 + 0.3 * q[1], seed + 41) - 0.5));
    if (!(amt > 0)) continue;
    const dir = n2(sub2(q, cen)); R.P[i] = add(p, mul(f.dir3(...dir), amt));
  }
  // fibrillation: the surface near the worn edge bumps in / out a little (original surface points only; still at the clefts)
  const nrmV = R.P.map(() => [0, 0, 0]);
  for (const [a, b, c] of R.T) { const nn = crs(sub(R.P[b], R.P[a]), sub(R.P[c], R.P[a])); for (const v of [a, b, c]) { nrmV[v][0] += nn[0]; nrmV[v][1] += nn[1]; nrmV[v][2] += nn[2]; } }
  for (let i = 0; i < n; i++) {
    if (info[i].kind !== 'orig') continue;
    const p = R.P[i], q0 = f.to2(P0[i]), e = atDeg(E0, q0); if (!(e > 0)) continue;
    const rr = Math.hypot(q0[0] - cen[0], q0[1] - cen[1]) - atDeg(RIN, q0), near = fall(rr * 0.8) * (e / C.erodeMM);
    let still = 1;
    for (const c of clefts) { const d = sub2(q0, c.M0), a = dot2(d, c.N), g = dot2(d, c.T2); if (a > c.aIn - 2 && a < c.a1 + 0.8) still *= sstep(Math.abs(g) / 0.6); }
    const k = C.fibMM * 2 * (vnoise((p[0] + 0.37 * p[2]) / 0.45, (p[1] - 0.21 * p[2]) / 0.45, seed + 51) - 0.5) * near * still;
    if (k) R.P[i] = add(p, mul(nrm(nrmV[i]), k));
  }
  const json = {
    complex: {
      clefts: clefts.map(c => ({ M0: v4(f.to3(c.M0[0], c.M0[1], 0)), T: v4(nrm(f.dir3(...c.T2))), N: v4(nrm(f.dir3(...c.N))), aIn: r4(c.aIn), a1: r4(c.a1) })),
      lambdaMM: C.lambdaMM, gapMM: C.gapMM, baseOpen: C.baseOpen,
      erode: { c: v4(cen), fallMM: C.fallMM, b0: 0, e: Array.from(E0, r2), rin: Array.from(RIN, r2) },
    },
    dofs: clefts.flatMap((_, k) => [`cleft${k + 1}+`, `cleft${k + 1}-`]),
  };
  return { json, R, W, AA, counts: counts(R, m, W) };
}
