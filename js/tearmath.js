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
//  - knee-tears step 2B: BEND (flap, horizontal cleavage): the torn part turns about a hinge axis; each vertex by its own share
//    w of the angle (stored per vertex), so it bends (not a rigid block) next to where it stays attached. Flap: one axis (the
//    bottom of its base), 0 = in its bed, 1 = flipped 180° down under the meniscus next to it (start: hidden). Horizontal: the
//    upper leaf bends up about the split's deep end (an axis every 1 mm along it), up to 25°.
//    COMPLEX: 4 small clefts, each a small radial tear (two lips, own openings); the worn free edge is read back through the
//    wear (unerode) before the intact field is asked.
//  - Probe drag: the real probe tip TAKES a torn part when it touches it; the touched tissue point then follows the tip as
//    closely as the part can move (best state σ); the part is let go when the tip is more than RELEASE away from that point.
//    Let go: radial lips and a longitudinal fragment spring back; a bucket-handle settles where it is nearer: in place or in
//    the notch (push it back past half way and it reduces; pull it past half way and it falls into the notch).
//    Step 2B: a flap settles like a bucket-handle (in its bed or flipped under); a horizontal leaf and complex clefts spring
//    back. The horizontal leaf is taken only from inside the split (the tip at its mouth or under the leaf), not from on top.
//  - knee-tears repair R1 (js/repairmath.js): m.hold = null or a -> 0..1, how much the tissue at along-tear place a is held
//    closed by tied stitches (1 = held). Radial / longitudinal / bucket-handle only. Held tissue does not move (its share of the
//    motion is 1 − hold, in 1/32 steps), the touch distance sees it closed, and the probe cannot take it. No hold = as before.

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
// knee-tears repair R1: the share of the tear's motion left free at along-tear place a (1 − hold), in 1/32 steps (a few
// fragment poses to cache, not one per vertex)
const freeAt = (m, a) => (m.hold ? Math.round((1 - m.hold(a)) * 32) / 32 : 1);
export { freeAt };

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
  m.bistable = t.type === 'bucket' || t.type === 'flap';   // let go: settles at whichever end is nearer (else springs back)
  if (t.radial) {
    const r = t.radial;
    m.radial = { M0: P(r.M0), T: r.T, N: r.N, aIn: r.aIn * k, a1: r.a1 * k, lambda: r.lambdaMM * k, gap: r.gapMM * k, base: r.baseOpen };
    m.rest = [0, 0];
  } else if (t.bend) {          // knee-tears step 2B: flap, horizontal cleavage
    m.bend = bendModel(t, k);
    m.rest = [t.type === 'flap' ? 1 : 0];                   // the flap starts flipped under (hidden)
    if (t.type === 'horiz') m.takeOK = r => sheetGap(m.bend, r.q, r.c) < 0.0005 * (k / 0.001);   // only from inside the split
  } else if (t.complex) {
    const c = t.complex, e = c.erode;
    m.complex = { clefts: c.clefts.map(r => ({ M0: P(r.M0), T: r.T, N: r.N, aIn: r.aIn * k, a1: r.a1 * k, lambda: c.lambdaMM * k, gap: c.gapMM * k, base: c.baseOpen })),
      o: P(t.frame.o), ex: t.frame.ex, ez: t.frame.ez, c: e.c.map(x => x * k), e: e.e.map(x => x * k), rin: e.rin.map(x => x * k), fall: e.fallMM * k };
    m.rest = m.complex.clefts.flatMap(() => [0, 0]);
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
  if (m.bend || m.complex) { const q = m.bend ? bendMove(m.bend, state[0], p, wv, a) : complexMove(m.complex, state, p, wv, a, m.k); out[0] = q[0] - p[0]; out[1] = q[1] - p[1]; out[2] = q[2] - p[2]; return out; }
  if (m.radial) {
    const side = wv > 0 ? 0 : 1, s = radialShift(m.radial, Math.abs(wv), state[side]) * (wv > 0 ? 1 : -1) * freeAt(m, a);   // repair R1: held = closed
    out[0] = m.radial.T[0] * s; out[1] = m.radial.T[1] * s; out[2] = m.radial.T[2] * s;
    return out;
  }
  const q = fragMove(m, state[0] * freeAt(m, a), p, a, wv);   // repair R1: a held section stays in place
  out[0] = q[0] - p[0]; out[1] = q[1] - p[1]; out[2] = q[2] - p[2];
  return out;
}

// ---------- fragment ----------
/** Bin transform of the fragment at state σ: per bin { R (3×3), h (its centre as built), T (its centre now) }; cached on
 *  m.frag.cur. x -> T + R (x − h). */
export function fragPose(m, sig) {
  const F = m.frag;
  if (F.cur && F.cur.sig === sig && F.cur.stamp === F.stamp) return F.cur;
  if (m.hold) {   // repair R1: held sections use other states (1/32 steps): keep a few poses
    if (!F.poses || F.posesStamp !== F.stamp) { F.poses = new Map(); F.posesStamp = F.stamp; }
    const c = F.poses.get(sig); if (c) return (F.cur = c);
  }
  const bump = Math.sin(Math.PI * sig) * F.transit;
  const bins = F.bins.map(b => {
    const th = Math.hypot(...b.omega) * sig, R = th > 1e-12 ? rotM(nrm(b.omega), th) : [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const T = add(add(add(b.cen, mul(sub(b.cenT, b.cen), sig)), mul(m.n, bump * b.w)), sig > 0 ? b.push : [0, 0, 0]);
    return { R, h: b.cen, T };
  });
  F.cur = { sig, stamp: F.stamp, bins };
  if (m.hold) { if (F.poses.size > 64) F.poses.clear(); F.poses.set(sig, F.cur); }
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
/** knee-tears repair R1: the fragment's cut line at along-tear place a: { p (point), t (unit tangent, growing a) }. */
export function fragLineAt(m, a) {
  const F = m.frag, L = F.line, i = Math.max(F.seg[0], Math.min(F.seg[1] - 1, segAt(F.A, a))), e = sub(L[i + 1], L[i]), len = Math.hypot(...e) || 1;
  return { p: add(L[i], mul(e, (a - F.A[i]) / len)), t: mul(e, 1 / len) };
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
    if (!m.hold) return radialDist(m.radial, state[0], state[1], p, men);
    // repair R1: tied stitches hold the lips closed here (both the rest gap and the probe's opening)
    const f = freeAt(m, radialLocal(m.radial, p).a), res = radialDist(f < 1 ? { ...m.radial, gap: m.radial.gap * f } : m.radial, state[0], state[1], p, men);
    if (res.w !== undefined) res.w *= f;   // held tissue cannot be taken by the probe
    return res;
  }
  if (m.bend) return bendDist(m, state[0], p, men);
  if (m.complex) return complexDist(m, state, p, men);
  const F = m.frag;
  const near = inBox(F.box, p);
  if (!near) return { d: men(p), part: '' };
  const f = m.hold ? freeAt(m, fragLocal(m, p).a) : 1, sig = state[0] * f;   // repair R1: a held section stays in place
  const main = Math.max(men(p), -fragRegion(m, p));
  if (F.reach && sig > 0) {   // far from every moved section (by more than the fragment reaches): the fragment is not nearer
    const P = fragPose(m, sig); let dc = Infinity;
    for (const b of P.bins) { const d = sub(b.T, p); dc = Math.min(dc, dot(d, d)); }
    if (Math.sqrt(dc) - F.reach > main) return { d: main, part: '' };
  }
  const pieceAt = (x, a) => Math.max(men(x), fragRegion(m, x, a)), u = fragUnmove(m, sig, p, pieceAt), piece = pieceAt(u.p, u.a);
  return piece < main ? { d: piece, part: 'frag', q: u.p, w: fragW(F, u.a) * f, a: u.a } : { d: main, part: '' };
}

/** Radial tear (or one cleft of a complex tear): distance with the lips open by o0 (+ lip) and o1 (− lip). men = intact field. */
function radialDist(r, o0, o1, p, men) {
  const L = radialLocal(r, p);
  if (L.a > r.a1 + 0.003 || L.a < r.aIn - 0.004 || Math.abs(L.g) > 5 * r.lambda) return { d: men(p), part: '' };
  // undo the lip shift (two fixed-point steps); crossing the cut plane on the way back = in the gap between the lips
  const side = L.g >= 0 ? 0 : 1, sg = side ? -1 : 1, o = side ? o1 : o0;
  let q = p;
  for (let it = 0; it < 2; it++) { const w = radialLocal(r, q).w; q = sub(p, mul(r.T, sg * radialShift(r, w, o))); }
  const Lq = radialLocal(r, q), part = side ? 'lip-' : 'lip+';
  if (Lq.a < r.a1 && Math.sign(Lq.g || 1) !== sg) {
    const wf = clamp01((r.a1 - L.a) / (r.a1 - r.aIn)), fp = radialShift(r, wf, o0), fm = radialShift(r, wf, o1);
    const inGap = Math.min(fp - L.g, L.g + fm), d0 = men(p);
    return { d: d0 < 0 ? Math.max(1e-5, inGap) : d0, part, q, w: Lq.w };
  }
  return { d: men(q), part, q, w: Lq.w };
}

// ---------- knee-tears step 2B: bend (flap, horizontal cleavage) ----------
/** The bend model from a tears.json entry (k = metres per json mm). */
function bendModel(t, k) {
  const b = t.bend, P = v => v.map(x => x * k), fr = t.frame;
  const B = { kind: b.kind, Th: b.maxDeg * Math.PI / 180, o: P(fr.o), n: fr.n, ex: fr.ex, ez: fr.ez };
  if (b.kind === 'flap') {
    B.axis = { H: P(b.H), k: b.k, e1: b.e1 }; B.blend = b.blendMM * k; B.poly = b.poly.map(P); B.reach = b.reachMM * k;
  } else {
    B.a0 = b.a0 * k; B.a1 = b.a1 * k; B.ramp = b.rampMM * k; B.end = b.endMM * k;
    B.axes = b.axes.map(x => ({ a: x.a * k, H: P(x.H), k: x.k, e1: x.e1, depth: x.depth * k }));
    const pl = b.polar;
    B.polar = { c: pl.c.map(x => x * k), phi0: pl.phi0 * Math.PI / 180, span: pl.spanDeg * Math.PI / 180, post: pl.postFirst, s0: pl.s0, ds: pl.ds,
      a: pl.a.map(x => x * k), rin: pl.rin.map(x => x * k) };
    const g = b.sheet; B.sheet = { a0: g.a0 * k, b0: g.b0 * k, step: g.step * k, na: g.na, nb: g.nb, h: Float64Array.from(g.h, x => x * k) };
  }
  return B;
}
const sstep = x => { const t = clamp01(x); return t * t * (3 - 2 * t); };
/** Rotate vector v about unit axis k by th (Rodrigues). */
function rotV(k, th, v) {
  const c = Math.cos(th), s = Math.sin(th), kv = dot(k, v), x = crs(k, v);
  return [v[0] * c + x[0] * s + k[0] * kv * (1 - c), v[1] * c + x[1] * s + k[1] * kv * (1 - c), v[2] * c + x[2] * s + k[2] * kv * (1 - c)];
}
const toPlane = (B, p) => { const d = sub(p, B.o); return [dot(d, B.ex), dot(d, B.ez)]; };
/** Flap place (in the meniscus plane): signed distance to its outline polygon, < 0 inside. */
function polyDist(poly, q) {
  let d = Infinity, inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j], ex = b[0] - a[0], ey = b[1] - a[1], ll = ex * ex + ey * ey, t = ll ? clamp01(((q[0] - a[0]) * ex + (q[1] - a[1]) * ey) / ll) : 0;
    d = Math.min(d, Math.hypot(a[0] + ex * t - q[0], a[1] + ey * t - q[1]));
    if ((a[1] > q[1]) !== (b[1] > q[1]) && q[0] < (b[0] - a[0]) * (q[1] - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
  }
  return inside ? -d : d;
}
/** Horizontal: { a (along the free edge), b (from it toward the rim, +) } of a point: on the ray from the meniscus's chart
 *  centre through it (in the meniscus plane), as the build maps it. Outside the mapped stretch: a far outside a0..a1. */
function edgeLocal(B, p) {
  const M = B.polar, q = toPlane(B, p), u = q[0] - M.c[0], v = q[1] - M.c[1];
  let x = Math.atan2(v, u) - M.phi0; x = ((x % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  let s = x / M.span; if (!M.post) s = 1 - s;
  const y = (s - M.s0) / M.ds, n = M.a.length;
  if (!(y >= 0 && y <= n - 1)) return { a: -1, b: 0 };
  const i = Math.min(n - 2, Math.floor(y)), t = y - i;
  return { a: M.a[i] + (M.a[i + 1] - M.a[i]) * t, b: Math.hypot(u, v) - (M.rin[i] + (M.rin[i + 1] - M.rin[i]) * t) };
}
function axisAt(B, a) {
  const X = B.axes, x = (a - X[0].a) / (X[1].a - X[0].a), i = Math.max(0, Math.min(X.length - 2, Math.floor(x))), t = clamp01(x - i), u = X[i], v = X[i + 1];
  const L = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  return { H: L(u.H, v.H), k: nrm(L(u.k, v.k)), e1: nrm(L(u.e1, v.e1)), depth: u.depth + (v.depth - u.depth) * t };
}
const sheetH = (B, a, b) => {
  const g = B.sheet, x = Math.max(0, Math.min(g.na - 1.0001, (a - g.a0) / g.step)), y = Math.max(0, Math.min(g.nb - 1.0001, (b - g.b0) / g.step)), i = Math.floor(x), j = Math.floor(y), tx = x - i, ty = y - j;
  const q = (ii, jj) => g.h[ii * g.nb + jj];
  return (q(i, j) * (1 - tx) + q(i + 1, j) * tx) * (1 - ty) + (q(i, j + 1) * (1 - tx) + q(i + 1, j + 1) * tx) * ty;
};
/** Horizontal: how far a rest point is above the split (m, − = below). c = its edgeLocal if known. */
export function sheetGap(B, p, c = null) { c = c || edgeLocal(B, p); return dot(sub(p, B.o), B.n) - sheetH(B, c.a, c.b); }
/** The place of the moving part (rest frame): < 0 inside. Flap: its outline (whole height). Horizontal: the upper leaf. */
function bendRegion(B, p, c = null) {
  if (B.kind === 'flap') return polyDist(B.poly, toPlane(B, p));
  c = c || edgeLocal(B, p);
  const ax = axisAt(B, c.a);
  return Math.max(c.b - ax.depth, B.a0 - c.a, c.a - B.a1, -sheetGap(B, p, c));
}
/** Share of the full turn of a rest point (as the build stores per vertex). */
function bendW(B, p, c = null) {
  if (B.kind === 'flap') return bendRegion(B, p) < 0 ? clamp01(dot(sub(p, B.axis.H), B.axis.e1) / B.blend) : 0;
  c = c || edgeLocal(B, p);
  if (bendRegion(B, p, c) >= 0) return 0;
  const ax = axisAt(B, c.a);
  return sstep((c.a - B.a0) / B.end) * sstep((B.a1 - c.a) / B.end) * sstep((ax.depth - c.b) / B.ramp);
}
/** Where rest point p (share w of the turn; a = its along-tear place, horizontal) is at state σ. */
function bendMove(B, sig, p, w, a) {
  if (!(w > 0) || !(sig > 0)) return p;
  const ax = B.kind === 'flap' ? B.axis : axisAt(B, a);
  return add(ax.H, rotV(ax.k, sig * B.Th * w, sub(p, ax.H)));
}
/** Rest points that a point q near the moved part may have come from (each turned by its own share of the angle). */
function bendUnmove(B, sig, q) {
  let ax, Wx, xb, c = null;
  if (B.kind === 'flap') { ax = B.axis; Wx = x => clamp01(x / B.blend); xb = B.blend; }
  else {
    c = edgeLocal(B, q); ax = axisAt(B, c.a);
    const T = sstep((c.a - B.a0) / B.end) * sstep((B.a1 - c.a) / B.end);
    Wx = x => T * sstep(x / B.ramp); xb = B.ramp;
  }
  const d = sub(q, ax.H), e2 = crs(ax.k, ax.e1), x = dot(d, ax.e1), y = dot(d, e2), r = Math.hypot(x, y), al = Math.atan2(y, x), th = sig * B.Th;
  const out = [], push = xp => out.push(add(ax.H, rotV(ax.k, -th * Wx(xp), d)));
  const xr = r * Math.cos(al - th * Wx(xb + 1));   // beyond the bend zone: one rigid turn
  if (xr >= xb) push(xr);
  const F = xp => r * Math.cos(al - th * Wx(xp)) - xp;
  let x0 = 0, f0 = F(0);
  for (let i = 1; i <= 8; i++) {
    const x1 = xb * i / 8, f1 = F(x1);
    if (f0 === 0) push(x0);
    else if (f0 * f1 < 0) { let lo = x0, hi = x1, flo = f0; for (let it = 0; it < 14; it++) { const mid = (lo + hi) / 2, fm = F(mid); if (fm * flo <= 0) hi = mid; else { lo = mid; flo = fm; } } push((lo + hi) / 2); }
    x0 = x1; f0 = f1;
  }
  return out;
}
/** Bend tear: distance to (meniscus minus the moving part's place) ∪ (the moving part where it is now). */
function bendDist(m, sig, p, men) {
  const B = m.bend;
  if (B.kind === 'flap') { if (Math.hypot(...sub(p, B.axis.H)) > B.reach + 0.003 * (m.k / 0.001)) return { d: men(p), part: '' }; }
  else {
    const c = edgeLocal(B, p), s = m.k / 0.001;
    if (c.a < B.a0 - 0.003 * s || c.a > B.a1 + 0.003 * s || c.b < -0.006 * s || c.b > 0.016 * s) return { d: men(p), part: '' };
  }
  const reg = bendRegion(B, p);
  if (B.kind === 'horiz' && sig < 0.05) {   // the split is (nearly) closed: a tip at its mouth, just above or below it, is at the leaf
    const c = edgeLocal(B, p), gap = sheetGap(B, p, c), s = m.k / 0.001;
    if (Math.abs(gap) < 0.0006 * s && c.b < axisAt(B, c.a).depth && c.a > B.a0 && c.a < B.a1) {
      const q = add(p, mul(B.n, 0.00005 * s - gap)), d = men(p);
      return { d, part: 'frag', q, w: bendW(B, q), a: c.a, c };
    }
  }
  if (!(sig > 0)) { const d = men(p); return reg < 0 ? { d, part: 'frag', q: p, w: bendW(B, p), a: B.kind === 'flap' ? 0 : edgeLocal(B, p).a } : { d, part: '' }; }
  const main = Math.max(men(p), -reg);
  let best = null;
  for (const pc of bendUnmove(B, sig, p)) { const piece = Math.max(men(pc), bendRegion(B, pc)); if (!best || piece < best.d) best = { d: piece, q: pc }; }
  if (best && best.d < main) { const c = B.kind === 'flap' ? null : edgeLocal(B, best.q); return { d: best.d, part: 'frag', q: best.q, w: bendW(B, best.q, c), a: c ? c.a : 0, c }; }
  return { d: main, part: '' };
}

// ---------- knee-tears step 2B: complex / degenerative ----------
/** The worn edge: how far (m, in the meniscus plane, out from the chart centre) a rest point was pushed. */
function wearAt(C, p) {
  const d = sub(p, C.o), u = dot(d, C.ex) - C.c[0], v = dot(d, C.ez) - C.c[1], r = Math.hypot(u, v);
  let x = Math.atan2(v, u) * 180 / Math.PI; x = ((x % 360) + 360) % 360;
  const i = Math.floor(x), t = x - i, j = (i + 1) % 360, e = C.e[i] * (1 - t) + C.e[j] * t;
  if (!(e > 0) || r < 1e-9) return null;
  const rr = r - (C.rin[i] * (1 - t) + C.rin[j] * t), f = rr <= 0 ? 1 : rr >= C.fall ? 0 : (1 - rr / C.fall) ** 2;
  return f > 0 ? { k: e * f, dir: add(mul(C.ex, u / r), mul(C.ez, v / r)) } : null;
}
/** Worn (drawn) point -> where it was before the wear (three fixed-point steps). */
export function unwear(C, p) {
  let q = p;
  for (let it = 0; it < 3; it++) { const w = wearAt(C, q); if (!w) return q; q = sub(p, mul(w.dir, w.k)); }
  return q;
}
function complexMove(C, state, p, wv, a, k) {
  if (!wv) return p;
  const i = Math.max(0, Math.min(C.clefts.length - 1, Math.round(a / k))), r = C.clefts[i], side = wv > 0 ? 0 : 1, s = radialShift(r, Math.abs(wv), state[2 * i + side]) * (wv > 0 ? 1 : -1);
  return s ? add(p, mul(r.T, s)) : p;
}
function complexDist(m, state, p, men) {
  const C = m.complex, menW = q => men(unwear(C, q));
  let bi = -1, bg = Infinity;
  C.clefts.forEach((r, i) => { const L = radialLocal(r, p); if (L.a > r.a1 + 0.003 || L.a < r.aIn - 0.004 || Math.abs(L.g) > 5 * r.lambda) return; if (Math.abs(L.g) < bg) { bg = Math.abs(L.g); bi = i; } });
  if (bi < 0) return { d: menW(p), part: '' };
  const res = radialDist(C.clefts[bi], state[2 * bi], state[2 * bi + 1], p, menW);
  if (res.part) { res.dof = 2 * bi + (res.part === 'lip-' ? 1 : 0); res.a = bi * m.k; }
  return res;
}

/** Where the torn tissue point q (rest; a = along-tear for a fragment) is at state value x of dof `dof`. */
export function pointAt(m, dof, x, q, a) {
  if (m.bend) return bendMove(m.bend, x, q, bendW(m.bend, q), a);
  if (m.complex) { const r = m.complex.clefts[dof >> 1], w = radialLocal(r, q).w, s = radialShift(r, w, x) * (dof & 1 ? -1 : 1); return add(q, mul(r.T, s)); }
  if (m.radial) { const L = radialLocal(m.radial, q), s = radialShift(m.radial, L.w, x) * (dof === 0 ? 1 : -1) * freeAt(m, L.a); return add(q, mul(m.radial.T, s)); }
  return fragMove(m, x * freeAt(m, a), q, a, 1);   // repair R1: x * free share (held = stays)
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
      if (m.bistable && (was < 0.5) !== (b.x < 0.5)) ev.push('flip');
      const now = pointAt(m, t.dof, b.x, t.q, t.a);
      st.speed = dt > 0 ? Math.hypot(...sub(now, before)) / dt : 0;
    }
  } else if (st.take) { st.take = null; ev.push('drop'); }
  if (!st.take && tip) {
    const r = distFn(tip);
    if (r.part && r.d < DRAG.takeM && r.w >= DRAG.minW && (!m.takeOK || m.takeOK(r))) {
      const dof = r.dof !== undefined ? r.dof : r.part === 'lip-' ? 1 : 0;
      st.take = { dof, q: r.q, a: r.a };
      ev.push('take');
    }
  }
  // parts not held: radial lips / longitudinal fragment spring back; a bucket-handle settles in place or in the notch
  for (let d = 0; d < st.state.length; d++) {
    if (st.take && st.take.dof === d) continue;
    const x = st.state[d];
    if (m.bistable) {
      const goal = x >= 0.5 ? 1 : 0, step = DRAG.settlePerS * dt;
      st.state[d] = Math.abs(goal - x) <= step ? goal : x + Math.sign(goal - x) * step;
    } else if (x !== 0) {
      const y = x * Math.exp(-dt / DRAG.springS);
      st.state[d] = y < 1e-3 ? 0 : y;
    }
  }
  return ev;
}
