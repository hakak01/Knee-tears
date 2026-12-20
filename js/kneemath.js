// Kn33-box: plain maths for the true knee (no three.js, so Node tests can use it).
// The knee files hold a RIGHT knee (oks003 mirrored, tools/parts/trueknee.mjs). A LEFT knee is the same mesh drawn
// through a mirror: js/boxmath.js kneePlacement(…, { side: 'left' }) gives a placement with det −1.

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const rot = (R, v) => [R[0] * v[0] + R[1] * v[1] + R[2] * v[2], R[3] * v[0] + R[4] * v[1] + R[5] * v[2], R[6] * v[0] + R[7] * v[1] + R[8] * v[2]];
const dist = (a, b) => Math.hypot(...sub(a, b));

/** Row-major 3×3 determinant (+1 = right knee drawn as is, −1 = mirrored left knee). */
export function det3(R) {
  return R[0] * (R[4] * R[8] - R[5] * R[7]) - R[1] * (R[3] * R[8] - R[5] * R[6]) + R[2] * (R[3] * R[7] - R[4] * R[6]);
}

/** Room point -> knee frame (R is orthogonal, so its inverse is its transpose, mirror or not). */
export function toKnee(place, p) {
  const R = place.R, v = sub(p, place.t), k = place.s ? 1 / (place.s * place.s) : 1;   // knee-tears pull-out: R may hold a zoom s
  return [(R[0] * v[0] + R[3] * v[1] + R[6] * v[2]) * k, (R[1] * v[0] + R[4] * v[1] + R[7] * v[2]) * k, (R[2] * v[0] + R[5] * v[1] + R[8] * v[2]) * k];
}

// ---------- phase 2: ligaments / tendon between a bone that stays and one that moves (knee positions) ----------
/** Main axis (unit) and centre of a flat x,y,z point array (power iteration on the covariance). */
export function mainAxisOf(V) {
  const n = V.length / 3, c = [0, 0, 0];
  for (let i = 0; i < V.length; i += 3) { c[0] += V[i] / n; c[1] += V[i + 1] / n; c[2] += V[i + 2] / n; }
  const C = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < V.length; i += 3) {
    const d = [V[i] - c[0], V[i + 1] - c[1], V[i + 2] - c[2]];
    for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) C[3 * r + k] += d[r] * d[k];
  }
  let a = [1, 1, 1];
  for (let it = 0; it < 60; it++) { const b = rot(C, a), l = Math.hypot(...b) || 1; a = b.map(x => x / l); }
  return { c, ax: a };
}
/** Follow weights along a band (ACL, PCL, patellar tendon): 0 at the end that stays, 1 at the end that moves.
 *  stayOf(p) = smaller at the staying end (e.g. distance to the tibia minus distance to the femur). */
export function lineWeights(V, stayOf) {
  const { c, ax } = mainAxisOf(V), n = V.length / 3, t = new Float32Array(n);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { t[i] = (V[3 * i] - c[0]) * ax[0] + (V[3 * i + 1] - c[1]) * ax[1] + (V[3 * i + 2] - c[2]) * ax[2]; lo = Math.min(lo, t[i]); hi = Math.max(hi, t[i]); }
  const end = k => [c[0] + ax[0] * k, c[1] + ax[1] * k, c[2] + ax[2] * k];
  const flip = stayOf(end(hi)) < stayOf(end(lo));   // the hi end stays: weights run the other way
  for (let i = 0; i < n; i++) { const s = (t[i] - lo) / Math.max(1e-9, hi - lo); t[i] = flip ? 1 - s : s; }
  return t;
}
/** Straight blend of each point between where it is (weight 0) and where the moving bone's matrix M takes it (weight 1).
 *  base, out: flat x,y,z arrays; M: column-major 4×4 (null = put the base back). */
export function blendLine(base, w, M, out) {
  if (!M) { out.set(base); return out; }
  for (let i = 0; i < w.length; i++) {
    const k = w[i], x = base[3 * i], y = base[3 * i + 1], z = base[3 * i + 2];
    out[3 * i] = x + (M[0] * x + M[4] * y + M[8] * z + M[12] - x) * k;
    out[3 * i + 1] = y + (M[1] * x + M[5] * y + M[9] * z + M[13] - y) * k;
    out[3 * i + 2] = z + (M[2] * x + M[6] * y + M[10] * z + M[14] - z) * k;
  }
  return out;
}
/** Column-major 4×4 rigid matrix applied to a point. */
export const apply4 = (M, p) => [M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], M[2] * p[0] + M[6] * p[1] + M[10] * p[2] + M[14]];

// ---------- v4.2: portals in the pose now ----------
/** Follow weight of a portal: mean weight w of the n tendon vertices (base, flat x,y,z, metres) nearest the portal (mm). */
export function portalWeight(pmm, base, w, n = 20) {
  const q = pmm.map(x => x / 1000), d = [];
  for (let i = 0; i < w.length; i++) d.push([Math.hypot(base[3 * i] - q[0], base[3 * i + 1] - q[1], base[3 * i + 2] - q[2]), w[i]]);
  d.sort((a, b) => a[0] - b[0]);
  const k = Math.min(n, d.length);
  return k ? d.slice(0, k).reduce((s, x) => s + x[1], 0) / k : 0;
}
/** A portal (mm, knee frame, MRI pose) in the pose where the patella moved by P (column-major 4×4): it goes front-back and
 *  sideways like the patellar tendon there (weight w, as blendLine moves the tendon) and keeps its height (mm, rounded 0.01). */
export function portalNow(pmm, w, P) {
  const v = pmm.map(x => x / 1000), q = apply4(P, v);
  return [(v[0] + (q[0] - v[0]) * w) * 1000, pmm[1], (v[2] + (q[2] - v[2]) * w) * 1000].map(x => Math.round(x * 100) / 100);
}

// ---------- v4.5: leg holder on the tibial shaft; the distended knee in extension ----------
/** Forward lean (°) of the tibial SHAFT vs the knee frame's +y (the plateau normal): centroids of two slices near the tibia's
 *  cut end (pos: flat x,y,z in m; s = knee size): [end, end + 10 mm] -> [end + 15, end + 25 mm]. + = the shaft goes up and to
 *  the front. oks003: 6.7° (its posterior tibial slope). The leg holder (js/boxmath.js legFrame) holds the shaft, not the plateau. */
export function shaftLean(pos, s = 1) {
  let lo = Infinity;
  for (let i = 1; i < pos.length; i += 3) lo = Math.min(lo, pos[i]);
  const cen = (a, b) => {
    const c = [0, 0, 0, 0];
    for (let i = 0; i < pos.length; i += 3) { const y = pos[i + 1] - lo; if (y >= a * s && y <= b * s) { c[0] += pos[i]; c[1] += pos[i + 1]; c[2] += pos[i + 2]; c[3]++; } }
    return c[3] ? c.map(x => x / c[3]) : null;
  };
  const A = cen(0, 0.010), B = cen(0.015, 0.025);
  return A && B ? Math.atan2(B[2] - A[2], B[1] - A[1]) * 180 / Math.PI : 0;
}
// Distended knee (arthroscopy fluid): in extension the patella lifts off the trochlea by FLUID.gapMM (js/posefit.js; the
// Position page sets it), less with flexion and none from fadeDeg on (the patella is then held in the trochlea; joint volume
// falls with flexion, Funk 1991). The portals lie lower (further back) in extension (portalDropMM), at the level of that gap,
// so the scope from the front wall goes between the patella and the trochlea (v4.5 test: 6 mm gap -> scope from AL passes
// straight in with ~6 mm to bone, from AM tilted ~10° down). 90° is unchanged.
export const FLUID = { gapMM: 6, fadeDeg: 60 };
// portals in extension: dropMM lower + perGap × the gap (they ride up ~0.6 mm with the tendon per mm the patella lifts)
// knee-tears (oks008): dropMM 0 (Kn33-box oks003: 3.5). Tried 3–15 mm total at a 6 mm gap: 3–4 mm lets the scope go straight
// in from BOTH portals clear of bone (≥ 2.5 mm, the scope's radius is 2 mm; ~6 mm tilted); 7 mm left AL only 0.5 mm.
export const PORTAL_EXT = { dropMM: 0, perGap: 0.6 };
/** 1 at 0° flexion -> 0 at FLUID.fadeDeg and beyond. */
export const extFade = flexDeg => Math.min(1, Math.max(0, 1 - flexDeg / FLUID.fadeDeg));
/** How much lower (further back, mm at true size) the portals lie at this flexion with this fluid gap (mm). */
export const portalDropMM = (flexDeg, gapMM = FLUID.gapMM) => (PORTAL_EXT.dropMM + PORTAL_EXT.perGap * gapMM) * extFade(flexDeg);
