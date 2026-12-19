// knee-tears step 2A: meniscal tear maths (plain JS, no three.js; Node tests). Metres, knee frame (+x medial, +y up, +z front),
// the meniscus as built (MRI pose; js/tear.js undoes the meniscus slide before asking). The torn meshes are made by
// tools/parts/tears.mjs; models/knee/tears.json holds each tear's numbers (mm, true size), turned into a model here.
//  - RADIAL: a vertical cut from the free edge through 60 % of the width. Each lip (+ = the anterior-horn side, − = the
//    posterior side) has its own opening 0..1: lip points move away from the cut by (base + opening) · gap · w, w = 1 at the
//    free edge on the cut, 0 at the crack tip, fading over ~4 mm away from the cut (an elastic wedge).
//  - FRAGMENT (vertical longitudinal, bucket-handle): the inner part between the tear and the free edge, attached at both
//    tear ends. One state σ 0..1. Each 1 mm section moves rigidly: turned by σ·omega about its centre, centre moved by
//    σ·(cenT − cen) (+ a lift over the rim / spines on the way). Longitudinal: the inner edge rises 22° about the bottom of
//    the torn face and slides 3 mm inward. Bucket-handle: the handle follows a path through the intercondylar notch (each
//    section turned along it, inner edge rolled up). Both fade to 0 at the tear ends (attached).
//  - dist(): signed distance to the torn meniscus (probe touch + stop): radial = the intact meniscus field read through the
//    lip motion (the gap between the lips is free); fragment = (meniscus minus the fragment's place) ∪ (the fragment moved).
//  - Probe drag: the real probe tip TAKES a torn part when it touches it; the touched tissue point then follows the tip as
//    closely as the part can move (best state σ); the part is let go when the tip is more than RELEASE away from that point.
//    Let go: radial lips and a longitudinal fragment spring back; a bucket-handle settles where it is nearer: in place or in
//    the notch (push it back past half way and it reduces; pull it past half way and it falls into the notch).

export const DRAG = {
  takeM: 0.0015,       // the tip takes a torn part when it is this close to it (or inside it)
  minW: 0.12,          // ...and that point moves at least this much with the part (not the solid meniscus around it)
  releaseM: 0.003,     // let go when the tissue point is this far from the tip (the part cannot follow)
  springS: 0.25,       // radial / longitudinal: back to rest with this time constant once let go
  settlePerS: 1.6,     // bucket-handle: settles toward in place / in the notch at this rate (of the full way) per second
  samples: 40,         // state search: samples over 0..1, then a finer search around the best
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp01 = x => Math.max(0, Math.min(1, x));
export const V = { sub, add, mul, dot, crs, nrm };

/** Rotation matrix (row-major 3×3) about unit axis k by th radians. */
function rotM(k, th) {
  const c = Math.cos(th), s = Math.sin(th), t = 1 - c, [x, y, z] = k;
  return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
}
const mv = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
const mtv = (M, v) => [M[0] * v[0] + M[3] * v[1] + M[6] * v[2], M[1] * v[0] + M[4] * v[1] + M[7] * v[2], M[2] * v[0] + M[5] * v[1] + M[8] * v[2]];

/**
 * A tear model from a tears.json entry (mm) at knee size ks (js/kneescale.js KS.s). Returns
 * { id, type, men, dofs, k (metres per json mm), rest: initial state, … } plus the functions below.
 * displaced = start a bucket-handle in the notch.
 */
export function tearModel(t, ks = 1, displaced = false) {
  const k = 0.001 * ks, P = v => v.map(x => x * k);
  const m = { id: t.id, type: t.type, men: t.men, loc: t.loc, file: t.file, k, dofs: t.dofs.slice() };
  m.n = t.frame.n;
  if (t.radial) {
    const r = t.radial;
    m.radial = { M0: P(r.M0), T: r.T, N: r.N, aIn: r.aIn * k, a1: r.a1 * k, lambda: r.lambdaMM * k, gap: r.gapMM * k, base: r.baseOpen };
    m.rest = [0, 0];
  } else {
    const f = t.frag, sp = 1 * k;   // bins every 1 mm
    m.frag = { a0: f.a0 * k, a1: f.a1 * k, orient: f.orient, line: f.line.map(P), sp, transit: t.bucket ? t.bucket.transitMM * k : 0,
      bins: f.bins.map(b => ({ a: b.a * k, cen: P(b.cen), cenT: P(b.cenT), omega: b.omega, w: b.w, r: Math.max(0.5, b.hMM / 2) * k, push: [0, 0, 0] })) };
    const L = m.frag.line, A = [0];
    for (let i = 1; i < L.length; i++) A.push(A[i - 1] + Math.hypot(...sub(L[i], L[i - 1])));
    // the line was built in mm from a = 0 at its first point; its own lengths (scaled) match the json a values
    m.frag.A = A;
    // only the part of the cut line near the tear is searched (10 mm past each end)
    const segLo = A.findIndex(x => x > m.frag.a0 - 0.01 * ks), segHi = A.findIndex(x => x > m.frag.a1 + 0.01 * ks);
    m.frag.seg = [Math.max(0, segLo - 1), segHi < 0 ? L.length - 1 : Math.min(L.length - 1, segHi + 1)];
    // each bin's direction along the tear (from its neighbours' centres): along-tear place of a point near a bin
    const B = m.frag.bins;
    B.forEach((b, i) => { b.t = nrm(sub(B[Math.min(B.length - 1, i + 1)].cen, B[Math.max(0, i - 1)].cen)); });
    m.rest = [t.type === 'bucket' && displaced ? 1 : 0];
    let lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (const b of m.frag.bins) for (const p of [b.cen, b.cenT]) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], p[c]); hi[c] = Math.max(hi[c], p[c]); }
    m.frag.box = { lo: lo.map(x => x - 0.012 * ks), hi: hi.map(x => x + 0.012 * ks) };   // where the fragment can be (+12 mm)
  }
  return m;
}

// ---------- radial ----------
/** Radial: { a (along the cut, out from the centre), g (+ = anterior lip side), w (0..1 lip weight here, unsigned) }. */
export function radialLocal(r, p) {
  const d = sub(p, r.M0), a = dot(d, r.N), g = dot(d, r.T);
  const w = a < r.aIn - 0.002 ? 0 : clamp01((r.a1 - a) / (r.a1 - r.aIn)) * Math.exp(-Math.abs(g) / r.lambda);
  return { a, g, w };
}
/** Radial: how far a lip point with weight w moves at opening o (signed: + lip along +T). */
export const radialShift = (r, w, o) => (r.base + o) * r.gap * w;

/** Offset (m) of a rest vertex: stored weight wv (signed: + / − lip; radial) or along-tear a (fragment). state = model state. */
export function vertexOffset(m, state, p, wv, a, out = [0, 0, 0]) {
  if (m.radial) {
    const side = wv > 0 ? 0 : 1, s = radialShift(m.radial, Math.abs(wv), state[side]) * (wv > 0 ? 1 : -1);
    out[0] = m.radial.T[0] * s; out[1] = m.radial.T[1] * s; out[2] = m.radial.T[2] * s;
    return out;
  }
  const q = fragMove(m, state[0], p, a, wv);
  out[0] = q[0] - p[0]; out[1] = q[1] - p[1]; out[2] = q[2] - p[2];
  return out;
}

// ---------- fragment ----------
/** Bin transform of the fragment at state σ: per bin { R (3×3), h (its centre as built), T (its centre now) }; cached on
 *  m.frag.cur. x -> T + R (x − h). */
export function fragPose(m, sig) {
  const F = m.frag;
  if (F.cur && F.cur.sig === sig && F.cur.stamp === F.stamp) return F.cur;
  const bump = Math.sin(Math.PI * sig) * F.transit;
  const bins = F.bins.map(b => {
    const th = Math.hypot(...b.omega) * sig, R = th > 1e-12 ? rotM(nrm(b.omega), th) : [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const T = add(add(add(b.cen, mul(sub(b.cenT, b.cen), sig)), mul(m.n, bump * b.w)), sig > 0 ? b.push : [0, 0, 0]);
    return { R, h: b.cen, T };
  });
  F.cur = { sig, stamp: F.stamp, bins };
  return F.cur;
}
const binAt = (F, a) => { const x = (a - F.bins[0].a) / F.sp, i = Math.max(0, Math.min(F.bins.length - 2, Math.floor(x))); return { i, t: clamp01(x - i) }; };
const apply = (b, p) => add(mv(b.R, sub(p, b.h)), b.T);
const unapply = (b, q) => add(mtv(b.R, sub(q, b.T)), b.h);

/** Where rest point p (along-tear a, weight w > 0 = fragment) is at state σ. */
export function fragMove(m, sig, p, a, w = 1) {
  if (!(w > 0) || (sig === 0 && !m.frag.pushed)) return p;
  const F = m.frag, P = fragPose(m, sig), { i, t } = binAt(F, a), q0 = apply(P.bins[i], p), q1 = apply(P.bins[i + 1], p);
  return [q0[0] + (q1[0] - q0[0]) * t, q0[1] + (q1[1] - q0[1]) * t, q0[2] + (q1[2] - q0[2]) * t];
}

/** Closest point on the fragment's cut line (in the meniscus plane): { a, g (+ = outer side) }. hint = a guess of a: only
 *  the line within 3 mm of it is searched (none: a coarse search finds one, then 6 mm around it). */
export function fragLocal(m, p, hint = null) {
  const F = m.frag, L = F.line, n = m.n;
  let best = Infinity, bk = 0, bt = 0, s0 = F.seg[0], s1 = F.seg[1];
  let w = 0.003 * (m.k / 0.001);
  if (hint === null) {   // no guess: every 8th point of the line first (it is smooth), then near the nearest of those
    let bd = Infinity;
    for (let i = s0; i <= s1; i += 8) { const d = sub(p, L[i]), d2 = dot(d, d) - dot(d, n) ** 2; if (d2 < bd) { bd = d2; hint = F.A[i]; } }
    w *= 2;
  }
  s0 = Math.max(s0, segAt(F.A, hint - w)); s1 = Math.min(s1, segAt(F.A, hint + w) + 1);
  for (let i = s0; i < s1; i++) {
    const e = sub(L[i + 1], L[i]), ee = dot(e, e) - dot(e, n) ** 2, d = sub(p, L[i]);
    let t = ee > 0 ? (dot(d, e) - dot(d, n) * dot(e, n)) / ee : 0; t = clamp01(t);
    const x = sub(d, mul(e, t)), d2 = dot(x, x) - dot(x, n) ** 2;
    if (d2 < best) { best = d2; bk = i; bt = t; }
  }
  const e = sub(L[bk + 1], L[bk]), len = Math.hypot(...e) || 1, tu = mul(e, 1 / len), right = crs(n, tu);
  return { a: F.A[bk] + bt * len, g: F.orient * dot(sub(p, L[bk]), right) };
}
/** Index of the line segment holding along-line place a (binary search in the cumulative lengths A). */
function segAt(A, a) { let lo = 0, hi = A.length - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (A[mid] <= a) lo = mid; else hi = mid; } return lo; }
/** Signed-distance-like value of the fragment's PLACE (as built): < 0 inside (inner side of the cut, between its ends). */
export function fragRegion(m, p, hint = null) {
  const F = m.frag, c = fragLocal(m, p, hint);
  return Math.max(c.g, F.a0 - c.a, c.a - F.a1);
}
/** Indices of the k sections whose moved centres are nearest q (nearest first). */
function nearestBins(bins, q, k) {
  const id = [], dd = [];
  for (let i = 0; i < bins.length; i++) {
    const T = bins[i].T, x = T[0] - q[0], y = T[1] - q[1], z = T[2] - q[2], d = x * x + y * y + z * z;
    if (id.length === k && d >= dd[k - 1]) continue;
    let j = Math.min(id.length, k - 1);
    while (j > 0 && dd[j - 1] > d) { dd[j] = dd[j - 1]; id[j] = id[j - 1]; j--; }
    dd[j] = d; id[j] = i;
  }
  return id;
}
/** A point near the moved fragment -> the rest point it came from. Each 1 mm piece between two sections blends their
 *  moves (like fragMove): for the pieces near q, the blend that is consistent with its own along-tear place is solved
 *  (along-tear place = closest point on the cut line, nearly linear over 1 mm). Where the handle folds over itself a point
 *  has more than one source: of those that map back (within 0.3 mm) the one with the lowest score(p) is kept (tearDist:
 *  the most inside one); none maps back -> the nearest. */
export function fragUnmove(m, sig, q, score = null) {
  const F = m.frag;
  if (sig === 0 && !F.pushed) return { p: q, a: fragLocal(m, q).a };
  const P = fragPose(m, sig), B = F.bins, near = nearestBins(P.bins, q, 5), seen = new Set(), last = B.length - 2;
  let best = null;
  const lerp = (x, y, t) => [x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t];
  const tryPiece = j => {
    if (j < 0 || j > last || seen.has(j)) return;
    seen.add(j);
    const p0 = unapply(P.bins[j], q), p1 = unapply(P.bins[j + 1], q), u0 = fragLocal(m, p0, B[j].a).a - B[j].a, u1 = fragLocal(m, p1, B[j + 1].a).a - B[j].a;
    const den = F.sp - (u1 - u0);   // place(t) ≈ u0 + (u1 − u0) t must be t · sp
    let t = Math.abs(den) > 1e-12 ? u0 / den : 0.5;
    if ((t < -0.05 && j > 0) || (t > 1.05 && j < last)) return;
    t = clamp01(t);
    const p = lerp(p0, p1, t), a = fragLocal(m, p, B[j].a + t * F.sp).a, e = Math.hypot(...sub(fragMove(m, sig, p, a, 1), q));
    const c = { p, a, e, s: score && e < 3e-4 ? score(p, a) : Infinity };
    if (!best || c.s < best.s || (c.s === best.s && e < best.e)) best = c;
  };
  for (const i of near) { tryPiece(i - 1); tryPiece(i); if (!score && best && best.e < 2e-5) break; }
  if (!best) { const p = unapply(P.bins[near[0]], q); return { p, a: fragLocal(m, p).a }; }
  return { p: best.p, a: best.a };
}
/** Fragment reach: the farthest a fragment vertex (rest positions P flat xyz, weights W, along-tear A; metres) is from its
 *  section centre. Sets m.frag.reach: tearDist skips the fragment search when a point is clearly farther from it. */
export function fragReach(m, P, W, A) {
  const F = m.frag; if (!F) return 0;
  let r = 0;
  for (let i = 0; i < W.length; i++) {
    if (!(W[i] > 0)) continue;
    const k = Math.max(0, Math.min(F.bins.length - 1, Math.round((A[i] - F.bins[0].a) / F.sp))), c = F.bins[k].cen;
    r = Math.max(r, Math.hypot(P[3 * i] - c[0], P[3 * i + 1] - c[1], P[3 * i + 2] - c[2]));
  }
  return (F.reach = r + 0.001 * (m.k / 0.001));
}
const inBox = (b, p) => p[0] > b.lo[0] && p[0] < b.hi[0] && p[1] > b.lo[1] && p[1] < b.hi[1] && p[2] > b.lo[2] && p[2] < b.hi[2];
export const fragW = (F, a) => { if (a <= F.a0 || a >= F.a1) return 0; const { i, t } = binAt(F, a); return F.bins[i].w * (1 - t) + F.bins[i + 1].w * t; };

/**
 * Signed distance (m) at rest-frame point p to the torn meniscus at state `state`. men(p) = the intact menisci field (rest).
 * Returns { d, part: '' | 'lip+' | 'lip-' | 'frag' (what is nearest), q (rest point of the nearest torn tissue), w }.
 */
export function tearDist(m, state, p, men) {
  if (m.radial) {
    const r = m.radial, L = radialLocal(r, p);
    if (L.a > r.a1 + 0.003 || L.a < r.aIn - 0.004 || Math.abs(L.g) > 5 * r.lambda) return { d: men(p), part: '' };
    // undo the lip shift (two fixed-point steps); crossing the cut plane on the way back = in the gap between the lips
    const side = L.g >= 0 ? 0 : 1, sg = side ? -1 : 1;
    let q = p;
    for (let it = 0; it < 2; it++) { const w = radialLocal(r, q).w; q = sub(p, mul(r.T, sg * radialShift(r, w, state[side]))); }
    const Lq = radialLocal(r, q), part = side ? 'lip-' : 'lip+';
    if (Lq.a < r.a1 && Math.sign(Lq.g || 1) !== sg) {
      const wf = clamp01((r.a1 - L.a) / (r.a1 - r.aIn)), fp = radialShift(r, wf, state[0]), fm = radialShift(r, wf, state[1]);
      const inGap = Math.min(fp - L.g, L.g + fm), d0 = men(p);
      return { d: d0 < 0 ? Math.max(1e-5, inGap) : d0, part, q, w: Lq.w };
    }
    return { d: men(q), part, q, w: Lq.w };
  }
  const F = m.frag, sig = state[0];
  const near = inBox(F.box, p);
  if (!near) return { d: men(p), part: '' };
  const main = Math.max(men(p), -fragRegion(m, p));
  if (F.reach && sig > 0) {   // far from every moved section (by more than the fragment reaches): the fragment is not nearer
    const P = fragPose(m, sig); let dc = Infinity;
    for (const b of P.bins) { const d = sub(b.T, p); dc = Math.min(dc, dot(d, d)); }
    if (Math.sqrt(dc) - F.reach > main) return { d: main, part: '' };
  }
  const pieceAt = (x, a) => Math.max(men(x), fragRegion(m, x, a)), u = fragUnmove(m, sig, p, pieceAt), piece = pieceAt(u.p, u.a);
  return piece < main ? { d: piece, part: 'frag', q: u.p, w: fragW(F, u.a), a: u.a } : { d: main, part: '' };
}

/** Where the torn tissue point q (rest; a = along-tear for a fragment) is at state value x of dof `dof`. */
export function pointAt(m, dof, x, q, a) {
  if (m.radial) { const w = radialLocal(m.radial, q).w, s = radialShift(m.radial, w, x) * (dof === 0 ? 1 : -1); return add(q, mul(m.radial.T, s)); }
  return fragMove(m, x, q, a, 1);
}

/** Best state value (0..1) of `dof` so tissue point q comes nearest to target: { x, d (m, distance left) }. */
export function bestState(m, dof, q, a, target, n = DRAG.samples) {
  const f = x => { const p = pointAt(m, dof, x, q, a); return Math.hypot(p[0] - target[0], p[1] - target[1], p[2] - target[2]); };
  let bx = 0, bd = Infinity;
  for (let i = 0; i <= n; i++) { const x = i / n, d = f(x); if (d < bd) { bd = d; bx = x; } }
  let lo = Math.max(0, bx - 1 / n), hi = Math.min(1, bx + 1 / n);   // golden-section search around it
  const G = 0.381966;
  let x1 = lo + G * (hi - lo), x2 = hi - G * (hi - lo), f1 = f(x1), f2 = f(x2);
  for (let it = 0; it < 18; it++) {
    if (f1 < f2) { hi = x2; x2 = x1; f2 = f1; x1 = lo + G * (hi - lo); f1 = f(x1); }
    else { lo = x1; x1 = x2; f1 = f2; x2 = hi - G * (hi - lo); f2 = f(x2); }
  }
  const x = f1 < f2 ? x1 : x2, d = Math.min(f1, f2);
  return d < bd ? { x, d } : { x: bx, d: bd };
}

/**
 * The probe drag, one frame. st = { state: [..], take: null | { dof, q, a } , speed } (changed in place); m = model;
 * tip = the real probe tip (rest frame) or null (no probe); dist(p) = tearDist(m, st.state, p, men). Returns events:
 * 'take' (the tip took a torn part), 'drop' (let go), 'flip' (a bucket-handle crossed half way while held).
 */
export function dragStep(m, st, tip, dt, distFn) {
  const ev = [];
  st.speed = 0;
  if (st.take && tip) {
    const t = st.take, before = pointAt(m, t.dof, st.state[t.dof], t.q, t.a), b = bestState(m, t.dof, t.q, t.a, tip);
    if (b.d > DRAG.releaseM) { st.take = null; ev.push('drop'); }
    else {
      const was = st.state[t.dof];
      st.state[t.dof] = b.x;
      if (m.type === 'bucket' && (was < 0.5) !== (b.x < 0.5)) ev.push('flip');
      const now = pointAt(m, t.dof, b.x, t.q, t.a);
      st.speed = dt > 0 ? Math.hypot(...sub(now, before)) / dt : 0;
    }
  } else if (st.take) { st.take = null; ev.push('drop'); }
  if (!st.take && tip) {
    const r = distFn(tip);
    if (r.part && r.d < DRAG.takeM && r.w >= DRAG.minW) {
      const dof = r.part === 'lip-' ? 1 : 0;
      st.take = { dof, q: r.q, a: r.a };
      ev.push('take');
    }
  }
  // parts not held: radial lips / longitudinal fragment spring back; a bucket-handle settles in place or in the notch
  for (let d = 0; d < st.state.length; d++) {
    if (st.take && st.take.dof === d) continue;
    const x = st.state[d];
    if (m.type === 'bucket') {
      const goal = x >= 0.5 ? 1 : 0, step = DRAG.settlePerS * dt;
      st.state[d] = Math.abs(goal - x) <= step ? goal : x + Math.sign(goal - x) * step;
    } else if (x !== 0) {
      const y = x * Math.exp(-dt / DRAG.springS);
      st.state[d] = y < 1e-3 ? 0 : y;
    }
  }
  return ev;
}
